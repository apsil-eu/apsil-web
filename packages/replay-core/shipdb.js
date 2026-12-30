(function (global) {
  'use strict';

  function normalizePath(p) {
    return String(p || '').replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\/+/, '');
  }

  function basename(p) {
    var norm = normalizePath(p);
    var idx = norm.lastIndexOf('/');
    return idx >= 0 ? norm.slice(idx + 1) : norm;
  }

  function normalizeLookupKey(raw) {
    if (raw === null || raw === undefined) return '';
    var s = String(raw).trim();
    if (!s) return '';
    s = s.replace(/[\s\-]+/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '');
    s = s.replace(/_\d+$/, '');
    return s.toLowerCase();
  }

  function isSupportedShipDbIndexSchema(s) {
    return s === 'apsil_shipdb_index/1';
  }
  function isSupportedShipDbItemSchema(s) {
    return s === 'apsil_shipdb/1';
  }
  function isSupportedUnifiedPackObj(obj) {
    if (!obj || typeof obj !== 'object' || !obj.meta || obj.meta.schema !== 'apsil_unified_pack/1') return false;
    return Boolean(
      Array.isArray(obj.ships) ||
      (obj.maps_25d && typeof obj.maps_25d === 'object') ||
      (obj.tracks_3d && typeof obj.tracks_3d === 'object') ||
      (obj.interiors_25d && typeof obj.interiors_25d === 'object') ||
      (obj.models_3d && typeof obj.models_3d === 'object')
    );
  }

  function toNumOrNull(v) {
    return (typeof v === 'number' && isFinite(v)) ? v : null;
  }

  function toStrOrNull(v) {
    if (typeof v !== 'string') return null;
    var t = v.trim();
    return t.length > 0 ? t : null;
  }

  function readFileAsText(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function (ev) {
        resolve(ev && ev.target ? String(ev.target.result || '') : '');
      };
      reader.onerror = function () {
        reject(new Error('Failed to read file: ' + (file && file.name ? file.name : 'unknown')));
      };
      reader.readAsText(file, 'utf-8');
    });
  }

  function synthesizeIndexEntryFromShip(ship, relPath) {
    var shield = ship && ship.shield ? ship.shield : {};
    var cm = ship && ship.countermeasures ? ship.countermeasures : {};
    var flare = cm.flare || {};
    var noise = cm.noise || {};
    var wm = ship && ship.weapon_mounts && ship.weapon_mounts.summary ? ship.weapon_mounts.summary : {};
    var ms = ship && ship.missiles ? ship.missiles : {};
    var sz = ship && ship.size ? ship.size : {};
    var idVal = toStrOrNull(ship && ship.id) || basename(relPath).replace(/\.json$/i, '');
    return {
      id: idVal,
      class_name: toStrOrNull(ship && ship.class_name) || idVal,
      name: toStrOrNull(ship && ship.name) || idVal,
      family: toStrOrNull(ship && ship.family) || idVal,
      path: normalizePath(relPath || ('ships/' + idVal + '.json')),
      size_class: toNumOrNull(sz.class),
      shield_faces: toNumOrNull(shield.faces),
      flare_capacity: toNumOrNull(flare.total_capacity),
      noise_capacity: toNumOrNull(noise.total_capacity),
      turret_count: toNumOrNull(wm.turret_count),
      pilot_mount_count: toNumOrNull(wm.pilot_mount_count),
      missile_count: toNumOrNull(ms.missile_count)
    };
  }

  function ShipDbStore() {
    this.clear();
  }

  ShipDbStore.prototype.clear = function () {
    this.loaded = false;
    this.sourceLabel = '';
    this.indexMeta = null;
    this.packMeta = null;
    this.fpsPhysics = null;
    this.entries = [];
    this.byClassName = Object.create(null);
    this.byId = Object.create(null);
    this.byName = Object.create(null);
    this.fileByPath = Object.create(null);
    this.fileByBasename = Object.create(null);
    this.shipCache = Object.create(null);
    this.unmatchedKeys = [];
  };

  ShipDbStore.prototype._indexEntry = function (entry) {
    if (!entry || typeof entry !== 'object') return;
    var id = toStrOrNull(entry.id);
    var className = toStrOrNull(entry.class_name);
    var name = toStrOrNull(entry.name);
    if (!id && !className) return;
    if (!id) entry.id = className.toLowerCase();
    this.entries.push(entry);

    if (className) {
      var ck = normalizeLookupKey(className);
      if (ck && !this.byClassName[ck]) this.byClassName[ck] = entry;
      var cRaw = className.trim().toLowerCase();
      if (cRaw && !this.byClassName[cRaw]) this.byClassName[cRaw] = entry;
    }
    if (Array.isArray(entry.class_aliases)) {
      for (var ai = 0; ai < entry.class_aliases.length; ai++) {
        var aliasRaw = toStrOrNull(entry.class_aliases[ai]);
        if (!aliasRaw) continue;
        var ak = normalizeLookupKey(aliasRaw);
        if (ak && !this.byClassName[ak]) this.byClassName[ak] = entry;
        var aLow = aliasRaw.toLowerCase();
        if (aLow && !this.byClassName[aLow]) this.byClassName[aLow] = entry;
      }
    }
    if (entry.id) {
      var ik = normalizeLookupKey(entry.id);
      if (ik && !this.byId[ik]) this.byId[ik] = entry;
      var iRaw = String(entry.id).trim().toLowerCase();
      if (iRaw && !this.byId[iRaw]) this.byId[iRaw] = entry;
    }
    if (name) {
      var nk = name.toLowerCase();
      if (nk && !this.byName[nk]) this.byName[nk] = entry;
    }
  };

  ShipDbStore.prototype._recordUnmatched = function (rawKey) {
    var s = toStrOrNull(rawKey);
    if (!s) return;
    for (var i = 0; i < this.unmatchedKeys.length; i++) {
      if (this.unmatchedKeys[i] === s) return;
    }
    this.unmatchedKeys.push(s);
  };

  function isBlobLike(x) {
    return Boolean(x && typeof x === 'object' && ((typeof Blob !== 'undefined' && x instanceof Blob) || typeof x.slice === 'function'));
  }

  function extractParsedObjectEntry(item) {
    if (!item || typeof item !== 'object' || isBlobLike(item)) return null;
    if (item.data && typeof item.data === 'object') {
      return { obj: item.data, name: toStrOrNull(item.name) || 'memory.json' };
    }
    return { obj: item, name: toStrOrNull(item.name) || 'memory.json' };
  }

  ShipDbStore.prototype.loadFromFileList = function (fileList) {
    var self = this;
    var files = [];
    if (fileList && fileList.length) {
      for (var i = 0; i < fileList.length; i++) {
        files.push(fileList[i]);
      }
    }
    if (files.length === 0) {
      return Promise.reject(new Error('No files selected for ShipDB.'));
    }

    // Direct support for already-decompressed / parsed JS objects (e.g. .json.gz packs)
    if (files.length === 1) {
      var parsedEntry = extractParsedObjectEntry(files[0]);
      if (parsedEntry) {
        var pObj = parsedEntry.obj;
        if (isSupportedUnifiedPackObj(pObj)) {
          return Promise.resolve().then(function () {
            return self.loadFromUnifiedPack(pObj, parsedEntry.name || 'unified-pack');
          });
        }
        if (isSupportedShipDbIndexSchema(pObj.schema) && Array.isArray(pObj.ships)) {
          return Promise.resolve().then(function () {
            return self.loadFromObjects(pObj, null, parsedEntry.name || 'index.json');
          });
        }
        if (isSupportedShipDbItemSchema(pObj.schema)) {
          return Promise.resolve().then(function () {
            self.clear();
            self.loaded = true;
            self.sourceLabel = basename(parsedEntry.name || 'ship.json');
            self.indexMeta = {
              schema: pObj.schema || 'apsil_shipdb/1',
              generated_utc: null,
              ship_count: 1,
              item_count: null
            };
            var sEntry = synthesizeIndexEntryFromShip(pObj, parsedEntry.name || 'ship.json');
            self._indexEntry(sEntry);
            self.shipCache[sEntry.id] = pObj;
            return { loaded: true, shipCount: self.entries.length, sourceLabel: self.sourceLabel };
          });
        }
        return Promise.reject(new Error('Unsupported ShipDB object schema (expected apsil_unified_pack/1, apsil_shipdb_index/1, or apsil_shipdb/1).'));
      }
    }

    // Locate index.json with shortest normalized path
    var indexFile = null;
    var indexPath = '';
    var normEntries = new Array(files.length);
    for (var j = 0; j < files.length; j++) {
      var f = files[j];
      var rel = normalizePath(f.webkitRelativePath || f.name);
      normEntries[j] = { file: f, path: rel, lower: rel.toLowerCase() };
      if (normEntries[j].lower === 'index.json' || normEntries[j].lower.slice(-11) === '/index.json') {
        if (!indexFile || rel.length < indexPath.length) {
          indexFile = f;
          indexPath = rel;
        }
      }
    }

    if (indexFile) {
      var rootPrefix = '';
      var slashIdx = indexPath.lastIndexOf('/');
      if (slashIdx >= 0) {
        rootPrefix = indexPath.slice(0, slashIdx + 1);
      }
      var labelParts = rootPrefix ? rootPrefix.replace(/\/+$/, '').split('/') : [];
      var label = labelParts.length > 0 ? labelParts[labelParts.length - 1] : 'index.json';

      return readFileAsText(indexFile).then(function (text) {
        var obj;
        try {
          obj = JSON.parse(text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text);
        } catch (err) {
          throw new Error('Invalid JSON in ShipDB index.json: ' + (err && err.message ? err.message : String(err)));
        }
        if (isSupportedUnifiedPackObj(obj)) {
          return self.loadFromUnifiedPack(obj, indexFile.name || 'unified-pack');
        }
        if (!obj || typeof obj !== 'object' || !isSupportedShipDbIndexSchema(obj.schema) || !Array.isArray(obj.ships)) {
          throw new Error('Unsupported ShipDB index schema (expected apsil_shipdb_index/1).');
        }

        self.clear();
        self.loaded = true;
        self.sourceLabel = label;
        self.indexMeta = {
          schema: obj.schema,
          generated_utc: toStrOrNull(obj.generated_utc),
          ship_count: obj.ships.length,
          item_count: toNumOrNull(obj.item_count)
        };

        for (var k = 0; k < normEntries.length; k++) {
          var ne = normEntries[k];
          if (ne.lower.slice(-5) !== '.json') continue;
          var subPath = ne.path;
          if (rootPrefix && ne.path.toLowerCase().indexOf(rootPrefix.toLowerCase()) === 0) {
            subPath = ne.path.slice(rootPrefix.length);
          }
          var normSub = normalizePath(subPath).toLowerCase();
          self.fileByPath[normSub] = ne.file;
          var base = basename(normSub).toLowerCase();
          if (base && !self.fileByBasename[base]) {
            self.fileByBasename[base] = ne.file;
          }
        }

        for (var s = 0; s < obj.ships.length; s++) {
          self._indexEntry(obj.ships[s]);
        }

        self.entries.sort(function (a, b) {
          var na = (a.name || a.class_name || a.id || '').toLowerCase();
          var nb = (b.name || b.class_name || b.id || '').toLowerCase();
          return na < nb ? -1 : (na > nb ? 1 : 0);
        });

        return {
          loaded: true,
          shipCount: self.entries.length,
          sourceLabel: self.sourceLabel
        };
      });
    }

    // Fallback: direct selection of one or more individual apsil_shipdb/1 JSON files
    var jsonFiles = [];
    for (var jf = 0; jf < normEntries.length; jf++) {
      if (normEntries[jf].lower.slice(-5) === '.json') {
        jsonFiles.push(normEntries[jf]);
      }
    }
    if (jsonFiles.length === 0) {
      return Promise.reject(new Error('No index.json or ship JSON files found in selection.'));
    }

    var reads = [];
    for (var r = 0; r < jsonFiles.length; r++) {
      (function (item) {
        reads.push(readFileAsText(item.file).then(function (txt) {
          try {
            var parsed = JSON.parse(txt.charCodeAt(0) === 0xFEFF ? txt.slice(1) : txt);
            if (isSupportedUnifiedPackObj(parsed)) {
              return { unifiedPack: parsed, path: item.path };
            }
            if (parsed && typeof parsed === 'object' && isSupportedShipDbItemSchema(parsed.schema)) {
              return { ship: parsed, path: item.path };
            }
          } catch (e) {
            return null;
          }
          return null;
        }));
      })(jsonFiles[r]);
    }

    return Promise.all(reads).then(function (results) {
      for (var ui = 0; ui < results.length; ui++) {
        if (results[ui] && results[ui].unifiedPack) {
          return self.loadFromUnifiedPack(results[ui].unifiedPack, basename(results[ui].path));
        }
      }
      var found = [];
      for (var fi = 0; fi < results.length; fi++) {
        if (results[fi] && results[fi].ship) found.push(results[fi]);
      }
      if (found.length === 0) {
        throw new Error('No valid apsil_shipdb_index/1 or apsil_shipdb/1 JSON found.');
      }

      self.clear();
      self.loaded = true;
      self.sourceLabel = found.length === 1 ? basename(found[0].path) : (found.length + ' ship JSONs');
      self.indexMeta = {
        schema: found[0].ship.schema || 'apsil_shipdb/1',
        generated_utc: null,
        ship_count: found.length,
        item_count: null
      };

      for (var idx = 0; idx < found.length; idx++) {
        var entry = synthesizeIndexEntryFromShip(found[idx].ship, found[idx].path);
        self._indexEntry(entry);
        self.shipCache[entry.id] = found[idx].ship;
      }

      return {
        loaded: true,
        shipCount: self.entries.length,
        sourceLabel: self.sourceLabel
      };
    });
  };

  ShipDbStore.prototype.loadFromObjects = function (indexObj, shipsMap, sourceLabel) {
    if (!indexObj || typeof indexObj !== 'object' || !isSupportedShipDbIndexSchema(indexObj.schema) || !Array.isArray(indexObj.ships)) {
      throw new Error('Invalid indexObj (expected schema apsil_shipdb_index/1 with ships array).');
    }
    this.clear();
    this.loaded = true;
    this.sourceLabel = toStrOrNull(sourceLabel) || 'memory';
    this.indexMeta = {
      schema: indexObj.schema,
      generated_utc: toStrOrNull(indexObj.generated_utc),
      ship_count: indexObj.ships.length,
      item_count: toNumOrNull(indexObj.item_count)
    };

    for (var i = 0; i < indexObj.ships.length; i++) {
      var entry = indexObj.ships[i];
      this._indexEntry(entry);
      if (shipsMap && typeof shipsMap === 'object') {
        var detail = shipsMap[entry.id] ||
                     shipsMap[entry.class_name] ||
                     (entry.path ? shipsMap[entry.path] : null) ||
                     (entry.path ? shipsMap[normalizePath(entry.path).toLowerCase()] : null);
        if (detail && typeof detail === 'object') {
          this.shipCache[entry.id] = detail;
        }
      }
    }

    this.entries.sort(function (a, b) {
      var na = (a.name || a.class_name || a.id || '').toLowerCase();
      var nb = (b.name || b.class_name || b.id || '').toLowerCase();
      return na < nb ? -1 : (na > nb ? 1 : 0);
    });

    return {
      loaded: true,
      shipCount: this.entries.length,
      sourceLabel: this.sourceLabel
    };
  };

  ShipDbStore.prototype.loadBuiltinBaseline = function (packObj) {
    if (!isSupportedUnifiedPackObj(packObj)) return false;
    this.baselineFpsPhysics = (packObj.fps_physics && typeof packObj.fps_physics === 'object') ? packObj.fps_physics : null;
    this.baselineClassSpecs = Array.isArray(packObj.ships) ? packObj.ships : [];
    this.baselineMeta = (packObj.meta && typeof packObj.meta === 'object') ? packObj.meta : null;
    return true;
  };

  ShipDbStore.prototype.loadFromUnifiedPack = function (packObj, sourceLabel, options) {
    if (!isSupportedUnifiedPackObj(packObj)) {
      throw new Error('Invalid Data Pack object (expected meta.schema apsil_unified_pack/1).');
    }
    var opts = (options && typeof options === 'object') ? options : {};
    var incomingShips = Array.isArray(packObj.ships) ? packObj.ships : [];
    var isAddOn = incomingShips.length === 0;
    var shouldMerge = Boolean(this.loaded && (opts.merge === true || (opts.merge !== false && isAddOn)));

    var nextLabel = toStrOrNull(sourceLabel) || 'unified-pack';
    if (!shouldMerge) {
      this.clear();
      this.loaded = true;
      this.sourceLabel = nextLabel;
      this.packMeta = (packObj.meta && typeof packObj.meta === 'object') ? packObj.meta : null;
      this.fpsPhysics = (packObj.fps_physics && typeof packObj.fps_physics === 'object') ? packObj.fps_physics : null;
    } else {
      this.loaded = true;
      if (this.sourceLabel && this.sourceLabel.indexOf(nextLabel) < 0) {
        this.sourceLabel = this.sourceLabel + ' + ' + nextLabel;
      }
      if (!this.fpsPhysics && packObj.fps_physics && typeof packObj.fps_physics === 'object') {
        this.fpsPhysics = packObj.fps_physics;
      }
    }
    this.indexMeta = {
      schema: 'apsil_unified_pack/1',
      profile: toStrOrNull(packObj.meta.profile),
      pack_format: toStrOrNull(packObj.meta.pack_format),
      generated_utc: toStrOrNull(packObj.meta.generated_utc),
      ship_count: this.entries.length + incomingShips.length,
      item_count: null
    };

    for (var i = 0; i < incomingShips.length; i++) {
      var s = incomingShips[i];
      if (!s || typeof s !== 'object') continue;
      var tac = (s.tactical && typeof s.tactical === 'object') ? s.tactical : {};
      var shIn = (s.shield && typeof s.shield === 'object') ? s.shield : {};
      var hlIn = (s.hull && typeof s.hull === 'object') ? s.hull : {};
      var cmIn = (s.countermeasures && typeof s.countermeasures === 'object') ? s.countermeasures : {};
      var flIn = (cmIn.flare && typeof cmIn.flare === 'object') ? cmIn.flare : {};
      var nsIn = (cmIn.noise && typeof cmIn.noise === 'object') ? cmIn.noise : {};
      var wmIn = (s.weapon_mounts && typeof s.weapon_mounts === 'object') ? s.weapon_mounts : {};
      var msIn = (s.missiles && typeof s.missiles === 'object') ? s.missiles : {};
      var crwIn = (s.crew && typeof s.crew === 'object') ? s.crew : {};

      var shFaces = (shIn.faces !== undefined && shIn.faces !== null) ? toNumOrNull(shIn.faces) : toNumOrNull(tac.shield_faces);
      var shHp = (shIn.hp_total !== undefined && shIn.hp_total !== null) ? toNumOrNull(shIn.hp_total) : toNumOrNull(tac.shield_hp);
      var shType = toStrOrNull(shIn.face_type) || (shFaces === 4 ? 'Quadrant' : (shFaces === 1 ? 'Bubble' : null));

      var flCap = (flIn.total_capacity !== undefined && flIn.total_capacity !== null) ? toNumOrNull(flIn.total_capacity) : toNumOrNull(tac.flare_capacity);
      var nsCap = (nsIn.total_capacity !== undefined && nsIn.total_capacity !== null) ? toNumOrNull(nsIn.total_capacity) : toNumOrNull(tac.noise_capacity);

      var mfrCode = toStrOrNull(s.manufacturer_code);
      var detail = {
        schema: 'apsil_shipdb/1',
        id: toStrOrNull(s.id) || normalizeLookupKey(s.class_name),
        class_name: toStrOrNull(s.class_name) || toStrOrNull(s.id),
        family: toStrOrNull(s.family) || toStrOrNull(s.id),
        name: toStrOrNull(s.name) || toStrOrNull(s.class_name) || toStrOrNull(s.id),
        manufacturer: { code: mfrCode, name: mfrCode },
        career: toStrOrNull(s.career),
        role: toStrOrNull(s.role),
        flags: (s.flags && typeof s.flags === 'object') ? s.flags : {},
        size: (s.size && typeof s.size === 'object') ? s.size : {},
        mass_kg: (s.mass_kg && typeof s.mass_kg === 'object') ? s.mass_kg : {},
        hull: {
          health: (hlIn.health !== undefined && hlIn.health !== null) ? toNumOrNull(hlIn.health) : toNumOrNull(tac.hull_hp),
          armor_health: toNumOrNull(hlIn.armor_health),
          cross_section: s.cross_section || null
        },
        shield: {
          face_type: shType,
          faces: shFaces,
          hp_total: shHp,
          regen_per_s: toNumOrNull(shIn.regen_per_s),
          generators: []
        },
        countermeasures: {
          flare: {
            launchers: toNumOrNull(flIn.launchers) !== null ? toNumOrNull(flIn.launchers) : (flCap && flCap > 0 ? 1 : 0),
            total_capacity: flCap,
            list: (flIn.range_m !== undefined || flIn.lifetime_s !== undefined)
              ? [{ range_m: toNumOrNull(flIn.range_m), lifetime_s: toNumOrNull(flIn.lifetime_s) }]
              : []
          },
          noise: {
            launchers: toNumOrNull(nsIn.launchers) !== null ? toNumOrNull(nsIn.launchers) : (nsCap && nsCap > 0 ? 1 : 0),
            total_capacity: nsCap,
            list: (nsIn.range_m !== undefined || nsIn.lifetime_s !== undefined)
              ? [{ range_m: toNumOrNull(nsIn.range_m), lifetime_s: toNumOrNull(nsIn.lifetime_s) }]
              : []
          }
        },
        crew: {
          min_crew: toNumOrNull(crwIn.min_crew),
          weapon_crew: toNumOrNull(crwIn.weapon_crew),
          crew_stations: toNumOrNull(crwIn.crew_stations),
          seats: Array.isArray(crwIn.seats) ? crwIn.seats : []
        },
        weapon_mounts: {
          summary: (wmIn.summary && typeof wmIn.summary === 'object') ? wmIn.summary : {
            turret_count: toNumOrNull(tac.turret_count),
            pilot_mount_count: toNumOrNull(tac.pilot_mount_count)
          },
          list: Array.isArray(wmIn.list) ? wmIn.list : []
        },
        missiles: {
          rack_count: toNumOrNull(msIn.rack_count),
          missile_count: (msIn.missile_count !== undefined && msIn.missile_count !== null) ? toNumOrNull(msIn.missile_count) : toNumOrNull(tac.missile_count),
          list: Array.isArray(msIn.list) ? msIn.list : []
        },
        weaponry: (s.weaponry && typeof s.weaponry === 'object') ? s.weaponry : {},
        flight: (s.flight && typeof s.flight === 'object') ? s.flight : {},
        physics: (s.physics && typeof s.physics === 'object') ? s.physics : null
      };

      var entry = synthesizeIndexEntryFromShip(detail, 'ships/' + detail.id + '.json');
      if (Array.isArray(s.class_aliases)) {
        entry.class_aliases = s.class_aliases.slice();
      }
      if (s.interior && typeof s.interior === 'object') {
        entry.interior = s.interior;
      }
      if (shouldMerge && this.byId[normalizeLookupKey(entry.id)]) {
        for (var ei = this.entries.length - 1; ei >= 0; ei--) {
          if (normalizeLookupKey(this.entries[ei].id) === normalizeLookupKey(entry.id)) {
            this.entries.splice(ei, 1);
          }
        }
      }
      this._indexEntry(entry);
      this.shipCache[entry.id] = detail;
    }

    this.entries.sort(function (a, b) {
      var na = (a.name || a.class_name || a.id || '').toLowerCase();
      var nb = (b.name || b.class_name || b.id || '').toLowerCase();
      return na < nb ? -1 : (na > nb ? 1 : 0);
    });

    return {
      loaded: true,
      shipCount: this.entries.length,
      sourceLabel: this.sourceLabel,
      hasFpsPhysics: Boolean(this.fpsPhysics)
    };
  };

  ShipDbStore.prototype._lookupExact = function (key) {
    if (!key) return null;
    if (this.byClassName[key]) return this.byClassName[key];
    if (this.byId[key]) return this.byId[key];
    return null;
  };

  ShipDbStore.prototype.resolveEntry = function (vehicleClassName, shipZone, vehicleName) {
    if (!this.loaded) return null;

    var candidates = [];
    if (toStrOrNull(vehicleClassName)) {
      candidates.push({ raw: vehicleClassName, source: 'class_name' });
    }
    if (toStrOrNull(shipZone)) {
      candidates.push({ raw: shipZone, source: 'ship_zone' });
    }

    for (var c = 0; c < candidates.length; c++) {
      var cand = candidates[c];
      var key = normalizeLookupKey(cand.raw);
      if (!key) continue;

      var exact = this._lookupExact(key);
      if (exact) {
        return {
          entry: exact,
          matchedKey: key,
          matchMethod: cand.source
        };
      }

      // Progressive suffix stripping (requires >= 2 segments remaining)
      var parts = key.split('_');
      while (parts.length > 2) {
        parts.pop();
        var shortened = parts.join('_');
        var stripped = this._lookupExact(shortened);
        if (stripped) {
          return {
            entry: stripped,
            matchedKey: shortened,
            matchMethod: 'suffix_strip'
          };
        }
      }
    }

    // Fallback: exact case-insensitive vehicle display name
    var vName = toStrOrNull(vehicleName);
    if (vName) {
      var nk = vName.toLowerCase();
      if (this.byName[nk]) {
        return {
          entry: this.byName[nk],
          matchedKey: nk,
          matchMethod: 'name'
        };
      }
    }

    // Record unmatched primary key without console.error
    var primaryRaw = toStrOrNull(vehicleClassName) || toStrOrNull(shipZone);
    if (primaryRaw) {
      this._recordUnmatched(primaryRaw);
    }
    return null;
  };

  ShipDbStore.prototype.getEntryById = function (id) {
    if (!id) return null;
    var key = String(id).trim().toLowerCase();
    return this.byId[key] || this.byClassName[key] || null;
  };

  ShipDbStore.prototype.getShipDetail = function (entry) {
    var self = this;
    if (!entry || !entry.id) return Promise.resolve(null);
    if (this.shipCache[entry.id]) {
      return Promise.resolve(this.shipCache[entry.id]);
    }

    var normPath = normalizePath(entry.path || '').toLowerCase();
    var file = normPath ? this.fileByPath[normPath] : null;
    if (!file && normPath) {
      var base = basename(normPath).toLowerCase();
      file = this.fileByBasename[base] || null;
    }
    if (!file) {
      return Promise.resolve(null);
    }

    return readFileAsText(file).then(function (txt) {
      try {
        var obj = JSON.parse(txt.charCodeAt(0) === 0xFEFF ? txt.slice(1) : txt);
        if (obj && typeof obj === 'object') {
          self.shipCache[entry.id] = obj;
          return obj;
        }
      } catch (e) {
        return null;
      }
      return null;
    }).catch(function () {
      return null;
    });
  };

  ShipDbStore.prototype.getSummary = function () {
    return {
      loaded: this.loaded,
      sourceLabel: this.sourceLabel,
      shipCount: this.entries.length,
      hasFpsPhysics: Boolean(this.fpsPhysics),
      unmatchedKeys: this.unmatchedKeys.slice()
    };
  };

  function extractShipMetrics(shipDetail, indexEntry) {
    var d = (shipDetail && typeof shipDetail === 'object') ? shipDetail : {};
    var idx = (indexEntry && typeof indexEntry === 'object') ? indexEntry : {};
    var sz = d.size || {};
    var sh = d.shield || {};
    var hl = d.hull || {};
    var cm = d.countermeasures || {};
    var fl = cm.flare || {};
    var ns = cm.noise || {};
    var flFirst = (Array.isArray(fl.list) && fl.list.length > 0) ? fl.list[0] : {};
    var nsFirst = (Array.isArray(ns.list) && ns.list.length > 0) ? ns.list[0] : {};
    var flt = d.flight || {};
    var crw = d.crew || {};
    var wm = d.weapon_mounts || {};
    var ms = d.missiles || {};
    var wpn = d.weaponry || {};
    var mfr = d.manufacturer || {};
    var mass = d.mass_kg || {};

    var shFaces = toNumOrNull(sh.faces);
    if (shFaces === null) shFaces = toNumOrNull(idx.shield_faces);

    var flareCap = toNumOrNull(fl.total_capacity);
    if (flareCap === null) flareCap = toNumOrNull(idx.flare_capacity);
    var noiseCap = toNumOrNull(ns.total_capacity);
    if (noiseCap === null) noiseCap = toNumOrNull(idx.noise_capacity);

    return {
      id: toStrOrNull(d.id) || toStrOrNull(idx.id),
      className: toStrOrNull(d.class_name) || toStrOrNull(idx.class_name),
      name: toStrOrNull(d.name) || toStrOrNull(idx.name) || toStrOrNull(d.class_name) || toStrOrNull(idx.class_name),
      family: toStrOrNull(d.family) || toStrOrNull(idx.family),
      manufacturer: toStrOrNull(mfr.name) || toStrOrNull(mfr.code),
      manufacturerCode: toStrOrNull(mfr.code),
      career: toStrOrNull(d.career),
      role: toStrOrNull(d.role),
      flags: {
        isSpaceship: Boolean(d.flags && d.flags.is_spaceship),
        isVehicle: Boolean(d.flags && d.flags.is_vehicle),
        isGravlev: Boolean(d.flags && d.flags.is_gravlev),
        isPowerSuit: Boolean(d.flags && d.flags.is_power_suit)
      },
      massTotalKg: toNumOrNull(mass.total),
      massHullKg: toNumOrNull(mass.hull),
      manufacturerCode: toStrOrNull(d.manufacturer && d.manufacturer.code) || null,
      size: {
        class: toNumOrNull(sz.class) !== null ? toNumOrNull(sz.class) : toNumOrNull(idx.size_class),
        lengthM: toNumOrNull(sz.length_m),
        widthM: toNumOrNull(sz.width_m),
        heightM: toNumOrNull(sz.height_m)
      },
      shield: {
        faceType: toStrOrNull(sh.face_type) || (shFaces === 4 ? 'Quadrant' : (shFaces === 1 ? 'Bubble' : null)),
        faces: shFaces,
        hpTotal: toNumOrNull(sh.hp_total),
        regenPerS: toNumOrNull(sh.regen_per_s),
        generators: Array.isArray(sh.generators) ? sh.generators : []
      },
      hull: {
        health: toNumOrNull(hl.health),
        armorHealth: toNumOrNull(hl.armor_health)
      },
      countermeasures: {
        flareCapacity: flareCap,
        flareLaunchers: toNumOrNull(fl.launchers),
        flareLifetimeS: toNumOrNull(flFirst.lifetime_s),
        flareRangeM: toNumOrNull(flFirst.range_m),
        noiseCapacity: noiseCap,
        noiseLaunchers: toNumOrNull(ns.launchers),
        // Use range_m (jamming bubble radius, e.g. 144m), NOT ammo_radius_m (projectile hitbox)
        noiseRangeM: toNumOrNull(nsFirst.range_m),
        noiseLifetimeS: toNumOrNull(nsFirst.lifetime_s)
      },
      flight: {
        scmMps: toNumOrNull(flt.scm_mps),
        boostForwardMps: toNumOrNull(flt.boost_forward_mps),
        maxMps: toNumOrNull(flt.max_mps),
        pitchDps: toNumOrNull(flt.pitch_dps),
        yawDps: toNumOrNull(flt.yaw_dps),
        rollDps: toNumOrNull(flt.roll_dps)
      },
      crew: {
        minCrew: toNumOrNull(crw.min_crew),
        weaponCrew: toNumOrNull(crw.weapon_crew),
        crewStations: toNumOrNull(crw.crew_stations),
        seats: Array.isArray(crw.seats) ? crw.seats : []
      },
      weaponMounts: {
        summary: (wm.summary && typeof wm.summary === 'object') ? wm.summary : {
          turret_count: toNumOrNull(idx.turret_count),
          pilot_mount_count: toNumOrNull(idx.pilot_mount_count)
        },
        list: Array.isArray(wm.list) ? wm.list : []
      },
      missiles: {
        rackCount: toNumOrNull(ms.rack_count),
        missileCount: toNumOrNull(ms.missile_count) !== null ? toNumOrNull(ms.missile_count) : toNumOrNull(idx.missile_count),
        list: Array.isArray(ms.list) ? ms.list : []
      },
      weaponry: {
        pilotDps: toNumOrNull(wpn.pilot_dps),
        pilotAlpha: toNumOrNull(wpn.pilot_alpha),
        turretDps: toNumOrNull(wpn.turret_dps),
        missileDamageTotal: toNumOrNull(wpn.missile_damage_total)
      },
      physics: (function () {
        var ph = (d.physics && typeof d.physics === 'object') ? d.physics : null;
        if (!ph) {
          return {
            boostPitchDps: null,
            boostYawDps: null,
            boostRollDps: null,
            maxLinearAccelMps2: null,
            maxG: null,
            boostCapacitorS: null
          };
        }
        var rotB = ph.boost_rotation || ph.angular_boosted || {};
        var acc = ph.acceleration || {};
        var accB = acc.boosted || {};
        var accR = acc.raw || {};
        var accCandidates = [accB.main, accB.maneuver, accR.main, accR.maneuver];
        var maxAccel = null;
        for (var ai = 0; ai < accCandidates.length; ai++) {
          var av = toNumOrNull(accCandidates[ai]);
          if (av !== null && av > 0 && (maxAccel === null || av > maxAccel)) {
            maxAccel = av;
          }
        }
        var maxG = maxAccel !== null ? (maxAccel / 9.80665) : toNumOrNull(ph.max_g);
        return {
          boostPitchDps: toNumOrNull(rotB.pitch_dps),
          boostYawDps: toNumOrNull(rotB.yaw_dps),
          boostRollDps: toNumOrNull(rotB.roll_dps),
          maxLinearAccelMps2: maxAccel,
          maxG: maxG,
          boostCapacitorS: toNumOrNull(ph.boost_capacitor_s)
        };
      })()
    };
  }

  ShipDbStore.normalizeLookupKey = normalizeLookupKey;
  ShipDbStore.extractShipMetrics = extractShipMetrics;

  global.ScReplayShipDb = ShipDbStore;
  global.ApsilReplayShipDb = ShipDbStore;
})(window);
