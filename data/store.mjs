import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * Evidence-based credibility bounds [floor, ceiling] & base confidence.
 * Prevents both upward pollution (troll brigades spoofing High 85%+ official stops)
 * and downward pollution (griefers mass-downvoting real official livestreams).
 */
export function getCredibilityBounds(sighting) {
  if (sighting.source === 'official_stream') {
    return { floor: 85, ceiling: 99, defaultBase: 95 };
  }
  if (sighting.source === 'social_clip') {
    return { floor: 45, ceiling: 84, defaultBase: 74 };
  }
  if (sighting.source === 'community' && sighting.proofUrl) {
    return { floor: 15, ceiling: 82, defaultBase: 55 };
  }
  // Text-only community tips & speculative rumors cannot cross into confirmed (>=55%)
  return { floor: 5, ceiling: 54, defaultBase: 35 };
}

/**
 * Logarithmic trust calculation with asymmetric downvote dampening (1.5x).
 */
export function computeConfidence(sighting, deltaUp, deltaDown) {
  const { floor, ceiling, defaultBase } = getCredibilityBounds(sighting);
  const base =
    typeof sighting.baseConfidence === 'number'
      ? Math.max(floor, Math.min(ceiling, sighting.baseConfidence))
      : defaultBase;

  const net = deltaUp - deltaDown * 1.5;
  let score = base;

  if (net > 0) {
    const gain = Math.round(6 * Math.log2(1 + net));
    score = base + gain;
  } else if (net < 0) {
    const drop = Math.round(8 * Math.log2(1 + Math.abs(net)));
    score = base - drop;
  }

  return Math.max(floor, Math.min(ceiling, score));
}

/**
 * Gently decays unverified community tips / rumors older than 24h
 * so old uncorroborated buzz fades out naturally during a multi-week tour.
 */
function applyFreshnessDecay(sighting) {
  if (sighting.status === 'verified' || sighting.source === 'official_stream') {
    return { ...sighting, stale: false };
  }
  const ageHours = (Date.now() - new Date(sighting.timestamp).getTime()) / 3600_000;
  if (!Number.isFinite(ageHours) || ageHours <= 24) {
    return { ...sighting, stale: false };
  }
  const extraDays = Math.floor((ageHours - 24) / 24) + 1;
  const decayed = Math.max(5, sighting.confidence - extraDays * 3);
  return {
    ...sighting,
    confidence: decayed,
    stale: ageHours >= 48
  };
}

export function createStore({ dbPath, seedJsonPath }) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS sightings (
      id TEXT PRIMARY KEY,
      video_id TEXT,
      source TEXT NOT NULL,
      status TEXT NOT NULL,
      confidence INTEGER NOT NULL DEFAULT 50,
      base_confidence INTEGER,
      title TEXT NOT NULL,
      landmark TEXT,
      city TEXT NOT NULL,
      country TEXT NOT NULL,
      country_code TEXT,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      precision TEXT NOT NULL DEFAULT 'city',
      radius_meters INTEGER NOT NULL DEFAULT 2000,
      timestamp TEXT NOT NULL,
      proof_url TEXT,
      reporter TEXT,
      notes TEXT,
      confirmations INTEGER NOT NULL DEFAULT 1,
      downvotes INTEGER NOT NULL DEFAULT 0,
      quarantined INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_sightings_timestamp ON sightings(timestamp DESC);
    CREATE INDEX IF NOT EXISTS idx_sightings_city ON sightings(city);

    CREATE TABLE IF NOT EXISTS confirmations_log (
      sighting_id TEXT NOT NULL,
      voter_hash TEXT NOT NULL,
      vote_type TEXT NOT NULL DEFAULT 'up',
      created_at TEXT NOT NULL,
      PRIMARY KEY (sighting_id, voter_hash),
      FOREIGN KEY (sighting_id) REFERENCES sightings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS webhooks (
      url TEXT PRIMARY KEY,
      countries_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS geocode_cache (
      query TEXT PRIMARY KEY,
      result_json TEXT NOT NULL,
      cached_at TEXT NOT NULL
    );
  `);

  // Safe schema migrations for existing SQLite databases
  const sightingCols = db.prepare('PRAGMA table_info(sightings)').all().map((c) => c.name);
  if (!sightingCols.includes('downvotes')) {
    db.exec('ALTER TABLE sightings ADD COLUMN downvotes INTEGER NOT NULL DEFAULT 0');
  }
  if (!sightingCols.includes('base_confidence')) {
    db.exec('ALTER TABLE sightings ADD COLUMN base_confidence INTEGER');
    db.exec('UPDATE sightings SET base_confidence = confidence WHERE base_confidence IS NULL');
  }
  if (!sightingCols.includes('quarantined')) {
    db.exec('ALTER TABLE sightings ADD COLUMN quarantined INTEGER NOT NULL DEFAULT 0');
  }
  const voteCols = db.prepare('PRAGMA table_info(confirmations_log)').all().map((c) => c.name);
  if (!voteCols.includes('vote_type')) {
    db.exec("ALTER TABLE confirmations_log ADD COLUMN vote_type TEXT NOT NULL DEFAULT 'up'");
  }

  const insertStmt = db.prepare(`
    INSERT OR IGNORE INTO sightings (
      id, video_id, source, status, confidence, base_confidence, title, landmark,
      city, country, country_code, lat, lng, precision, radius_meters,
      timestamp, proof_url, reporter, notes, confirmations, downvotes, quarantined
    ) VALUES (
      @id, @videoId, @source, @status, @confidence, @baseConfidence, @title, @landmark,
      @city, @country, @countryCode, @lat, @lng, @precision, @radiusMeters,
      @timestamp, @proofUrl, @reporter, @notes, @confirmations, @downvotes, @quarantined
    )
  `);

  function rowToSighting(r) {
    if (!r) return null;
    return applyFreshnessDecay({
      id: r.id,
      videoId: r.video_id || undefined,
      source: r.source,
      status: r.status,
      confidence: r.confidence,
      baseConfidence: r.base_confidence ?? r.confidence,
      title: r.title,
      landmark: r.landmark,
      city: r.city,
      country: r.country,
      countryCode: r.country_code || null,
      lat: r.lat,
      lng: r.lng,
      precision: r.precision,
      radiusMeters: r.radius_meters,
      timestamp: r.timestamp,
      proofUrl: r.proof_url || null,
      reporter: r.reporter,
      notes: r.notes,
      confirmations: r.confirmations,
      downvotes: r.downvotes || 0,
      quarantined: Boolean(r.quarantined)
    });
  }

  // One-time seed from JSON if database is empty
  const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM sightings').get();
  if (countRow.cnt === 0 && seedJsonPath && fs.existsSync(seedJsonPath)) {
    try {
      const seedData = JSON.parse(fs.readFileSync(seedJsonPath, 'utf-8'));
      if (Array.isArray(seedData)) {
        for (const s of seedData) {
          const conf =
            typeof s.confidence === 'number' ? s.confidence : s.status === 'verified' ? 90 : 40;
          insertStmt.run({
            id: s.id,
            videoId: s.videoId || null,
            source: s.source || 'official_stream',
            status: s.status || 'verified',
            confidence: conf,
            baseConfidence: conf,
            title: s.title || s.landmark || 'Sighting',
            landmark: s.landmark || null,
            city: s.city || 'Unknown',
            country: s.country || 'Unknown',
            countryCode: s.countryCode || null,
            lat: s.lat,
            lng: s.lng,
            precision: s.precision || 'city',
            radiusMeters: s.radiusMeters || 2000,
            timestamp: s.timestamp || new Date().toISOString(),
            proofUrl: s.proofUrl || null,
            reporter: s.reporter || 'IShowSpeed',
            notes: s.notes || null,
            confirmations: s.confirmations || 1,
            downvotes: s.downvotes || 0,
            quarantined: 0
          });
        }
      }
    } catch (err) {
      console.error('Seed warning:', err.message);
    }
  }

  const listActiveStmt = db.prepare('SELECT * FROM sightings WHERE quarantined = 0 ORDER BY timestamp DESC');
  const listAllStmt = db.prepare('SELECT * FROM sightings ORDER BY timestamp DESC');
  const getStmt = db.prepare('SELECT * FROM sightings WHERE id = ?');
  const deleteStmt = db.prepare('DELETE FROM sightings WHERE id = ?');
  const existsVideoStmt = db.prepare('SELECT 1 FROM sightings WHERE id = ? OR video_id = ? LIMIT 1');
  const existsCityStmt = db.prepare('SELECT 1 FROM sightings WHERE quarantined = 0 AND LOWER(city) = LOWER(?) LIMIT 1');
  const updateLiveStmt = db.prepare(`
    UPDATE sightings
    SET city = @city, country = @country, country_code = @countryCode,
        lat = @lat, lng = @lng, landmark = @landmark, timestamp = @timestamp
    WHERE id = @id
  `);
  const getExistingVoteStmt = db.prepare(
    'SELECT vote_type FROM confirmations_log WHERE sighting_id = ? AND voter_hash = ?'
  );
  const insertVoteStmt = db.prepare(`
    INSERT INTO confirmations_log (sighting_id, voter_hash, vote_type, created_at)
    VALUES (?, ?, ?, ?)
  `);
  const updateVoteTypeStmt = db.prepare(`
    UPDATE confirmations_log SET vote_type = ?, created_at = ?
    WHERE sighting_id = ? AND voter_hash = ?
  `);
  const countVotesByTypeStmt = db.prepare(`
    SELECT vote_type, COUNT(*) AS cnt
    FROM confirmations_log
    WHERE sighting_id = ?
    GROUP BY vote_type
  `);
  const updateScoreStmt = db.prepare(`
    UPDATE sightings
    SET confirmations = @confirmations,
        downvotes = @downvotes,
        confidence = @confidence,
        status = @status,
        quarantined = @quarantined
    WHERE id = @id
  `);

  // Webhooks prepared statements
  const upsertWebhookStmt = db.prepare(`
    INSERT INTO webhooks (url, countries_json, created_at)
    VALUES (?, ?, ?)
    ON CONFLICT(url) DO UPDATE SET countries_json = excluded.countries_json
  `);
  const deleteWebhookStmt = db.prepare('DELETE FROM webhooks WHERE url = ?');
  const listWebhooksStmt = db.prepare('SELECT url, countries_json, created_at FROM webhooks');

  // Geocode cache prepared statements
  const getGeoCacheStmt = db.prepare('SELECT result_json FROM geocode_cache WHERE query = ?');
  const setGeoCacheStmt = db.prepare(`
    INSERT OR REPLACE INTO geocode_cache (query, result_json, cached_at)
    VALUES (?, ?, ?)
  `);

  return {
    list({ includeQuarantined = false } = {}) {
      return (includeQuarantined ? listAllStmt.all() : listActiveStmt.all()).map(rowToSighting);
    },
    get(id) {
      return rowToSighting(getStmt.get(id));
    },
    delete(id) {
      const info = deleteStmt.run(id);
      return info.changes > 0;
    },
    hasVideoOrId(id, videoId) {
      return Boolean(existsVideoStmt.get(id, videoId || ''));
    },
    hasCity(city) {
      return Boolean(existsCityStmt.get(city));
    },
    insert(s) {
      const bounds = getCredibilityBounds(s);
      const initialConf = Math.max(
        bounds.floor,
        Math.min(bounds.ceiling, typeof s.confidence === 'number' ? s.confidence : bounds.defaultBase)
      );
      insertStmt.run({
        id: s.id,
        videoId: s.videoId || null,
        source: s.source,
        status: initialConf >= 55 ? 'verified' : 'unverified',
        confidence: initialConf,
        baseConfidence: initialConf,
        title: s.title,
        landmark: s.landmark || null,
        city: s.city,
        country: s.country,
        countryCode: s.countryCode || null,
        lat: s.lat,
        lng: s.lng,
        precision: s.precision || 'city',
        radiusMeters: s.radiusMeters || 2000,
        timestamp: s.timestamp,
        proofUrl: s.proofUrl || null,
        reporter: s.reporter || 'Spotter',
        notes: s.notes || null,
        confirmations: s.confirmations || 1,
        downvotes: s.downvotes || 0,
        quarantined: 0
      });
      return this.get(s.id);
    },
    updateLiveLocation(id, patch) {
      updateLiveStmt.run({
        id,
        city: patch.city,
        country: patch.country,
        countryCode: patch.countryCode || null,
        lat: patch.lat,
        lng: patch.lng,
        landmark: patch.landmark,
        timestamp: patch.timestamp
      });
      return this.get(id);
    },
    vote(id, voterHash, direction = 'up') {
      const dir = direction === 'down' ? 'down' : 'up';
      const target = this.get(id);
      if (!target) return { error: 'NOT_FOUND' };

      const existing = getExistingVoteStmt.get(id, voterHash);
      let nextConfirmations = target.confirmations || 0;
      let nextDownvotes = target.downvotes || 0;
      let switched = false;

      if (existing) {
        if (existing.vote_type === dir) {
          return { error: 'DUPLICATE_VOTE', sighting: target };
        }
        updateVoteTypeStmt.run(dir, new Date().toISOString(), id, voterHash);
        switched = true;
        if (dir === 'up') {
          nextConfirmations += 1;
          nextDownvotes = Math.max(0, nextDownvotes - 1);
        } else {
          nextDownvotes += 1;
          nextConfirmations = Math.max(0, nextConfirmations - 1);
        }
      } else {
        insertVoteStmt.run(id, voterHash, dir, new Date().toISOString());
        if (dir === 'up') nextConfirmations += 1;
        else nextDownvotes += 1;
      }

      const voteCounts = countVotesByTypeStmt.all(id);
      let loggedUp = 0;
      let loggedDown = 0;
      for (const row of voteCounts) {
        if (row.vote_type === 'up') loggedUp = row.cnt;
        else if (row.vote_type === 'down') loggedDown = row.cnt;
      }

      const nextConfidence = computeConfidence(target, loggedUp, loggedDown);
      const nextStatus = nextConfidence >= 55 ? 'verified' : 'unverified';

      // Auto-quarantine heavily disputed non-official tips off the public map
      const shouldQuarantine =
        target.source !== 'official_stream' &&
        nextDownvotes >= 5 &&
        nextDownvotes > nextConfirmations * 1.5;

      updateScoreStmt.run({
        id,
        confirmations: nextConfirmations,
        downvotes: nextDownvotes,
        confidence: nextConfidence,
        status: nextStatus,
        quarantined: shouldQuarantine ? 1 : 0
      });

      return {
        sighting: this.get(id),
        direction: dir,
        switched,
        quarantined: shouldQuarantine
      };
    },
    confirm(id, voterHash) {
      return this.vote(id, voterHash, 'up');
    },
    upsertWebhook(url, countries = []) {
      const cleanCountries = Array.isArray(countries)
        ? [...new Set(countries.map((c) => String(c).toUpperCase().slice(0, 4)))]
        : [];
      upsertWebhookStmt.run(url, JSON.stringify(cleanCountries), new Date().toISOString());
      return { url, countries: cleanCountries };
    },
    deleteWebhook(url) {
      return deleteWebhookStmt.run(url).changes > 0;
    },
    listWebhooks() {
      return listWebhooksStmt.all().map((r) => ({
        url: r.url,
        countries: JSON.parse(r.countries_json || '[]'),
        createdAt: r.created_at
      }));
    },
    getGeocodeCache(query) {
      const row = getGeoCacheStmt.get(query.toLowerCase());
      return row ? JSON.parse(row.result_json) : null;
    },
    setGeocodeCache(query, result) {
      setGeoCacheStmt.run(query.toLowerCase(), JSON.stringify(result), new Date().toISOString());
    },
    count() {
      return db.prepare('SELECT COUNT(*) AS cnt FROM sightings WHERE quarantined = 0').get().cnt;
    },
    close() {
      db.close();
    }
  };
}
