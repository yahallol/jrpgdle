/**
 * JRPGdle - Core Game Engine (Endless Mode)
 * Pure game logic, attribute comparison rules, search ranking, and localStorage persistence.
 * Decoupled from DOM rendering so new modes (Daily, Hardcore, etc.) can plug right in.
 */

(function (root) {
  'use strict';

  const MAX_GUESSES = 8;
  const YEAR_PARTIAL_RANGE = 3;
  const STORAGE_KEY = 'jrpgdle_endless_state_v1';

  /** Studio/publisher lineage expansions for fair partial matches */
  const STUDIO_LINEAGE = {
    'square enix': ['square', 'enix'],
    'square usa': ['square', 'square enix'],
    'bandai namco': ['namco', 'bandai'],
    'bandai namco studios': ['namco', 'bandai namco'],
    'namco tales studio': ['namco', 'bandai namco'],
    'wolf team': ['namco'],
    'studio zero': ['atlus'],
    'p-studio': ['atlus'],
    'ryu ga gotoku studio': ['sega'],
    'overworks': ['sega'],
    'team andromeda': ['sega'],
    'japan studio': ['sony'],
    'sonic! software planning': ['camelot'],
    'gust': ['koei tecmo'],
    'omega force': ['koei tecmo'],
    'nautilus': ['sacnoth'],
    'sacnoth': ['nautilus']
  };

  function normalizeText(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  function normalizeTagSet(tags) {
    return new Set((tags || []).map((t) => normalizeText(t)).filter(Boolean));
  }

  function expandStudioTags(tags) {
    const expanded = normalizeTagSet(tags);
    for (const tag of Array.from(expanded)) {
      const relatives = STUDIO_LINEAGE[tag];
      if (relatives) {
        relatives.forEach((rel) => expanded.add(rel));
      }
    }
    return expanded;
  }

  function setsEqual(setA, setB) {
    if (setA.size !== setB.size || setA.size === 0) return false;
    for (const item of setA) {
      if (!setB.has(item)) return false;
    }
    return true;
  }

  function setsIntersect(setA, setB) {
    for (const item of setA) {
      if (setB.has(item)) return true;
    }
    return false;
  }

  function compareStudioField(guessLabel, targetLabel, guessTags, targetTags) {
    const exactLabel = normalizeText(guessLabel) === normalizeText(targetLabel);
    const baseGuess = normalizeTagSet(guessTags);
    const baseTarget = normalizeTagSet(targetTags);

    if (exactLabel || setsEqual(baseGuess, baseTarget)) {
      return {
        value: guessLabel,
        status: 'exact',
        subhint: '',
        tooltip: 'Exact match!'
      };
    }

    const expGuess = expandStudioTags(guessTags);
    const expTarget = expandStudioTags(targetTags);
    if (setsIntersect(expGuess, expTarget)) {
      return {
        value: guessLabel,
        status: 'partial',
        subhint: 'Shared / lineage',
        tooltip: 'Partial match: shared co-studio or studio lineage'
      };
    }

    return {
      value: guessLabel,
      status: 'miss',
      subhint: '',
      tooltip: 'No match'
    };
  }

  function compareTagField(guessLabel, targetLabel, guessTags, targetTags, partialHint) {
    const exactLabel = normalizeText(guessLabel) === normalizeText(targetLabel);
    const setGuess = normalizeTagSet(guessTags);
    const setTarget = normalizeTagSet(targetTags);

    if (exactLabel || setsEqual(setGuess, setTarget)) {
      return {
        value: guessLabel,
        status: 'exact',
        subhint: '',
        tooltip: 'Exact match!'
      };
    }

    if (setsIntersect(setGuess, setTarget)) {
      return {
        value: guessLabel,
        status: 'partial',
        subhint: partialHint || 'Shared tag',
        tooltip: 'Partial match: shares at least one tag'
      };
    }

    return {
      value: guessLabel,
      status: 'miss',
      subhint: '',
      tooltip: 'No match'
    };
  }

  function comparePlatformField(guess, target) {
    const exactLabel = normalizeText(guess.originalPlatform) === normalizeText(target.originalPlatform);
    const platGuess = normalizeTagSet(guess.platformTags);
    const platTarget = normalizeTagSet(target.platformTags);

    if (exactLabel || setsEqual(platGuess, platTarget)) {
      return {
        value: guess.originalPlatform,
        status: 'exact',
        subhint: '',
        tooltip: 'Exact original platform match!'
      };
    }

    if (setsIntersect(platGuess, platTarget)) {
      return {
        value: guess.originalPlatform,
        status: 'partial',
        subhint: 'Shared platform',
        tooltip: 'Partial match: shares an original launch platform'
      };
    }

    const famGuess = normalizeTagSet(guess.platformFamily);
    const famTarget = normalizeTagSet(target.platformFamily);
    if (setsIntersect(famGuess, famTarget)) {
      return {
        value: guess.originalPlatform,
        status: 'partial',
        subhint: 'Same family',
        tooltip: 'Partial match: same console family'
      };
    }

    return {
      value: guess.originalPlatform,
      status: 'miss',
      subhint: '',
      tooltip: 'No platform match'
    };
  }

  function compareYearField(guessYear, targetYear) {
    const diff = targetYear - guessYear;
    if (diff === 0) {
      return {
        value: guessYear,
        status: 'exact',
        direction: 'exact',
        arrow: '',
        subhint: '',
        tooltip: 'Exact release year!'
      };
    }

    const isLater = diff > 0;
    const isClose = Math.abs(diff) <= YEAR_PARTIAL_RANGE;
    return {
      value: guessYear,
      status: isClose ? 'partial' : 'miss',
      direction: isLater ? 'later' : 'earlier',
      arrow: isLater ? '▲' : '▼',
      subhint: isLater ? 'LATER' : 'EARLIER',
      tooltip: isClose
        ? `Within ±${YEAR_PARTIAL_RANGE} years! Target released ${isLater ? 'later' : 'earlier'}.`
        : `Target released ${isLater ? 'later' : 'earlier'} than ${guessYear}.`
    };
  }

  /**
   * Compare a guessed JRPG against the mystery target JRPG.
   */
  function compareGuess(guess, target) {
    const isCorrect = guess.id === target.id;
    return {
      game: guess,
      isCorrect,
      clues: {
        year: compareYearField(guess.year, target.year),
        developer: compareStudioField(
          guess.developer,
          target.developer,
          guess.developerTags,
          target.developerTags
        ),
        publisher: compareStudioField(
          guess.publisher,
          target.publisher,
          guess.publisherTags,
          target.publisherTags
        ),
        combatStyle: compareTagField(
          guess.combatStyle,
          target.combatStyle,
          guess.combatTags,
          target.combatTags,
          'Related style'
        ),
        originalPlatform: comparePlatformField(guess, target),
        setting: compareTagField(
          guess.setting,
          target.setting,
          guess.settingTags,
          target.settingTags,
          'Shared theme'
        )
      }
    };
  }

  class JRPGdleEngine {
    constructor(database, storage) {
      this.database = Array.isArray(database) ? database.slice() : [];
      this.byId = new Map(this.database.map((g) => [g.id, g]));
      this.storage = storage !== undefined ? storage : this._defaultStorage();
      this.state = this._loadOrInitState();
    }

    _defaultStorage() {
      try {
        if (typeof localStorage !== 'undefined') {
          return localStorage;
        }
      } catch (_) {
        // Fallback to in-memory
      }
      return null;
    }

    _loadOrInitState() {
      if (this.storage) {
        try {
          const raw = this.storage.getItem(STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && parsed.targetId && this.byId.has(parsed.targetId)) {
              const cleanPlayed = Array.isArray(parsed.playedIds)
                ? parsed.playedIds.filter((id) => this.byId.has(id))
                : [];
              const cleanGuesses = Array.isArray(parsed.guesses)
                ? parsed.guesses.filter((id) => this.byId.has(id))
                : [];
              return {
                currentStreak: Number(parsed.currentStreak) || 0,
                bestStreak: Number(parsed.bestStreak) || 0,
                questNumber: Math.max(1, Number(parsed.questNumber) || 1),
                playedIds: cleanPlayed,
                targetId: parsed.targetId,
                guesses: cleanGuesses,
                status: ['playing', 'won', 'lost', 'gave_up'].includes(parsed.status)
                  ? parsed.status
                  : 'playing'
              };
            }
          }
        } catch (_) {
          // Corrupt storage; re-initialize cleanly
        }
      }

      const initialTarget = this._pickRandomUnplayed([], null);
      const fresh = {
        currentStreak: 0,
        bestStreak: 0,
        questNumber: 1,
        playedIds: [],
        targetId: initialTarget ? initialTarget.id : null,
        guesses: [],
        status: 'playing'
      };
      this._saveState(fresh);
      return fresh;
    }

    _saveState(stateObj) {
      const targetState = stateObj || this.state;
      if (!this.storage) return;
      try {
        this.storage.setItem(STORAGE_KEY, JSON.stringify(targetState));
      } catch (_) {
        // Ignore quota errors
      }
    }

    _pickRandomUnplayed(playedIds, avoidId) {
      const playedSet = new Set(playedIds || []);
      let pool = this.database.filter((g) => !playedSet.has(g.id));

      // If all games in the pool have been played, cycle cleanly
      if (pool.length === 0) {
        pool = this.database.filter((g) => g.id !== avoidId);
        if (pool.length === 0) pool = this.database.slice();
      }

      const idx = Math.floor(Math.random() * pool.length);
      return pool[idx] || null;
    }

    getMaxGuesses() {
      return MAX_GUESSES;
    }

    getTotalPoolSize() {
      return this.database.length;
    }

    getClearedCount() {
      return this.state.playedIds.length;
    }

    getTarget() {
      return this.byId.get(this.state.targetId) || null;
    }

    getState() {
      return {
        ...this.state,
        maxGuesses: MAX_GUESSES,
        remainingGuesses: Math.max(0, MAX_GUESSES - this.state.guesses.length),
        totalPool: this.database.length,
        clearedCount: this.state.playedIds.length
      };
    }

    getGuessHistory() {
      const target = this.getTarget();
      if (!target) return [];
      return this.state.guesses
        .map((id) => this.byId.get(id))
        .filter(Boolean)
        .map((guess) => compareGuess(guess, target));
    }

    isAlreadyGuessed(gameId) {
      return this.state.guesses.includes(gameId);
    }

    /**
     * Search available (unguessed) JRPGs matching query by title, alias, or release year.
     */
    searchGames(query, limit = 12) {
      const normQuery = normalizeText(query);
      const guessedSet = new Set(this.state.guesses);
      const candidates = this.database.filter((g) => !guessedSet.has(g.id));

      if (!normQuery) {
        return candidates
          .slice()
          .sort((a, b) => a.title.localeCompare(b.title))
          .slice(0, limit);
      }

      const scored = [];
      for (const game of candidates) {
        const normTitle = normalizeText(game.title);
        const normAliases = (game.aliases || []).map(normalizeText);
        const yearStr = String(game.year);

        let score = 0;
        if (normTitle === normQuery || normAliases.includes(normQuery)) {
          score = 100;
        } else if (normTitle.startsWith(normQuery)) {
          score = 85;
        } else if (normAliases.some((a) => a.startsWith(normQuery))) {
          score = 80;
        } else if (normTitle.split(/[\s:–-]+/).some((w) => w.startsWith(normQuery))) {
          score = 70;
        } else if (normTitle.includes(normQuery)) {
          score = 55;
        } else if (normAliases.some((a) => a.includes(normQuery))) {
          score = 50;
        } else if (yearStr.startsWith(normQuery)) {
          score = 40;
        }

        if (score > 0) {
          scored.push({ game, score });
        }
      }

      scored.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return a.game.title.localeCompare(b.game.title);
      });

      return scored.slice(0, limit).map((item) => item.game);
    }

    /** Find an exact match by title or alias (used to detect duplicates or direct enter) */
    findByExactQuery(query) {
      const normQuery = normalizeText(query);
      if (!normQuery) return null;
      return (
        this.database.find(
          (g) =>
            normalizeText(g.title) === normQuery ||
            (g.aliases || []).some((a) => normalizeText(a) === normQuery)
        ) || null
      );
    }

    submitGuess(gameId) {
      if (this.state.status !== 'playing') {
        return { ok: false, reason: 'round_over' };
      }

      const guessGame = this.byId.get(gameId);
      if (!guessGame) {
        return { ok: false, reason: 'not_found' };
      }

      if (this.state.guesses.includes(gameId)) {
        return { ok: false, reason: 'duplicate', game: guessGame };
      }

      const target = this.getTarget();
      const comparison = compareGuess(guessGame, target);
      this.state.guesses.push(gameId);

      if (comparison.isCorrect) {
        this.state.status = 'won';
        this.state.currentStreak += 1;
        if (this.state.currentStreak > this.state.bestStreak) {
          this.state.bestStreak = this.state.currentStreak;
        }
        this._markPlayed(target.id);
      } else if (this.state.guesses.length >= MAX_GUESSES) {
        this.state.status = 'lost';
        this.state.currentStreak = 0;
        this._markPlayed(target.id);
      }

      this._saveState();
      return {
        ok: true,
        comparison,
        state: this.getState(),
        target: this.state.status !== 'playing' ? target : null
      };
    }

    giveUp() {
      if (this.state.status !== 'playing') {
        return { ok: false, reason: 'round_over' };
      }

      const target = this.getTarget();
      this.state.status = 'gave_up';
      this.state.currentStreak = 0;
      if (target) {
        this._markPlayed(target.id);
      }
      this._saveState();

      return {
        ok: true,
        target,
        state: this.getState()
      };
    }

    _markPlayed(gameId) {
      if (!this.state.playedIds.includes(gameId)) {
        this.state.playedIds.push(gameId);
      }
    }

    startNextQuest() {
      const prevTargetId = this.state.targetId;

      // Reset cycle once all games in the pool have been encountered
      let playedIds = this.state.playedIds.slice();
      if (playedIds.length >= this.database.length) {
        playedIds = [];
      }

      const nextTarget = this._pickRandomUnplayed(playedIds, prevTargetId);
      this.state = {
        ...this.state,
        playedIds,
        questNumber: this.state.questNumber + 1,
        targetId: nextTarget ? nextTarget.id : null,
        guesses: [],
        status: 'playing'
      };
      this._saveState();
      return this.getState();
    }
  }

  const exported = {
    JRPGdleEngine,
    compareGuess,
    MAX_GUESSES,
    YEAR_PARTIAL_RANGE
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    root.JRPGdleEngine = JRPGdleEngine;
    root.JRPGdleCompare = compareGuess;
  }
})(typeof window !== 'undefined' ? window : globalThis);
