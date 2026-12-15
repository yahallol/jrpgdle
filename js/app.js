/**
 * JRPGdle - UI Controller
 * Connects JRPGdleEngine, RetroAudio, CoverArtLoader, and the classic 16-bit DOM interface.
 */

(function (root) {
  'use strict';

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function highlightMatch(title, query) {
    const clean = (query || '').trim();
    if (!clean) return escapeHtml(title);
    const idx = title.toLowerCase().indexOf(clean.toLowerCase());
    if (idx === -1) return escapeHtml(title);
    const before = escapeHtml(title.slice(0, idx));
    const match = escapeHtml(title.slice(idx, idx + clean.length));
    const after = escapeHtml(title.slice(idx + clean.length));
    return `${before}<mark>${match}</mark>${after}`;
  }

  class JRPGdleApp {
    constructor() {
      this.engine = new root.JRPGdleEngine(root.JRPG_DATABASE || []);
      this.audio = root.RetroAudio;
      this.coverLoader = root.CoverArtLoader || null;

      this.dropdownItems = [];
      this.activeIndex = -1;
      this.selectedGameId = null;
      this._coverRequestId = 0;

      this._cacheElements();
      this._bindEvents();
      this._syncAudioUI();
      this._syncDynamicCounts();
      this._renderFullState();
    }

    _syncDynamicCounts() {
      const total = this.engine.getTotalPoolSize();
      document.querySelectorAll('[data-game-count]').forEach((node) => {
        node.textContent = String(total);
      });
      if (this.el.statPoolPill) {
        this.el.statPoolPill.setAttribute(
          'title',
          `Unique JRPGs cleared in current ${total}-game cycle`
        );
      }
    }

    _cacheElements() {
      this.el = {
        statStreak: document.getElementById('stat-streak'),
        statBest: document.getElementById('stat-best'),
        statPool: document.getElementById('stat-pool'),
        statPoolPill: document.getElementById('stat-pool-pill'),
        questNumber: document.getElementById('quest-number'),
        hpBarFill: document.getElementById('hp-bar-fill'),
        hpProgressbar: document.getElementById('hp-progressbar'),
        hpNumbers: document.getElementById('hp-numbers'),

        btnHelp: document.getElementById('btn-help'),
        btnMute: document.getElementById('btn-mute'),
        soundIconUse: document.getElementById('sound-icon-use'),
        btnGiveUp: document.getElementById('btn-give-up'),
        btnNextInline: document.getElementById('btn-next-inline'),

        guessForm: document.getElementById('guess-form'),
        searchInput: document.getElementById('game-search'),
        btnClearSearch: document.getElementById('btn-clear-search'),
        btnSubmitGuess: document.getElementById('btn-submit-guess'),
        autocompleteList: document.getElementById('autocomplete-list'),
        statusMessage: document.getElementById('status-message'),

        guessRows: document.getElementById('guess-rows'),
        emptyState: document.getElementById('empty-state'),

        resultModal: document.getElementById('result-modal'),
        resultTitle: document.getElementById('result-title'),
        resultSubtitle: document.getElementById('result-subtitle'),
        revealGameTitle: document.getElementById('reveal-game-title'),
        revealGameFlavor: document.getElementById('reveal-game-flavor'),
        revealStatsGrid: document.getElementById('reveal-stats-grid'),
        modalTries: document.getElementById('modal-tries'),
        modalStreak: document.getElementById('modal-streak'),
        modalBest: document.getElementById('modal-best'),
        btnNextQuest: document.getElementById('btn-next-quest'),
        btnViewBoard: document.getElementById('btn-view-board'),

        coverFrame: document.getElementById('cover-portrait-frame'),
        coverImg: document.getElementById('reveal-cover-img'),
        coverFallback: document.getElementById('reveal-cover-fallback'),
        coverFallbackBadge: document.getElementById('cover-fallback-badge'),
        coverFallbackTitle: document.getElementById('cover-fallback-title'),
        coverFallbackYear: document.getElementById('cover-fallback-year'),
        coverFallbackDev: document.getElementById('cover-fallback-dev'),
        coverCaption: document.getElementById('cover-caption'),

        helpModal: document.getElementById('help-modal'),
        btnCloseHelp: document.getElementById('btn-close-help')
      };
    }

    _bindEvents() {
      // Search typing & focus
      this.el.searchInput.addEventListener('input', () => {
        this.selectedGameId = null;
        this.audio.playCursor();
        this._updateClearButton();
        this._openDropdown(this.el.searchInput.value);
      });

      this.el.searchInput.addEventListener('focus', () => {
        if (this.engine.getState().status === 'playing') {
          this._openDropdown(this.el.searchInput.value);
        }
      });

      this.el.searchInput.addEventListener('keydown', (e) => this._handleSearchKeydown(e));

      this.el.btnClearSearch.addEventListener('click', () => {
        this.el.searchInput.value = '';
        this.selectedGameId = null;
        this._updateClearButton();
        this.audio.playCursor();
        this._openDropdown('');
        this.el.searchInput.focus();
      });

      // Form submit
      this.el.guessForm.addEventListener('submit', (e) => {
        e.preventDefault();
        this._attemptSubmit();
      });

      // Click outside closes autocomplete dropdown
      document.addEventListener('click', (e) => {
        if (
          !this.el.autocompleteList.contains(e.target) &&
          !this.el.searchInput.contains(e.target) &&
          !this.el.btnClearSearch.contains(e.target)
        ) {
          this._closeDropdown();
        }
      });

      // Give up
      this.el.btnGiveUp.addEventListener('click', () => this._handleGiveUp());

      // Next Quest buttons (modal + inline header button)
      this.el.btnNextQuest.addEventListener('click', () => this._handleNextQuest());
      this.el.btnNextInline.addEventListener('click', () => this._handleNextQuest());

      // View board button closes result modal
      this.el.btnViewBoard.addEventListener('click', () => {
        this.audio.playCursor();
        this.el.resultModal.classList.add('hidden');
      });

      // Help modal
      this.el.btnHelp.addEventListener('click', () => {
        this.audio.playSelect();
        this.el.helpModal.classList.remove('hidden');
      });

      this.el.btnCloseHelp.addEventListener('click', () => {
        this.audio.playCursor();
        this.el.helpModal.classList.add('hidden');
      });

      this.el.helpModal.addEventListener('click', (e) => {
        if (e.target === this.el.helpModal) {
          this.el.helpModal.classList.add('hidden');
        }
      });

      this.el.resultModal.addEventListener('click', (e) => {
        if (e.target === this.el.resultModal) {
          this.el.resultModal.classList.add('hidden');
        }
      });

      // Sound mute/unmute toggle
      this.el.btnMute.addEventListener('click', () => {
        this.audio.toggleMute();
        this._syncAudioUI();
      });

      // Global shortcuts (Esc closes modals; M toggles sound when not typing in search)
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          this._closeDropdown();
          this.el.helpModal.classList.add('hidden');
          this.el.resultModal.classList.add('hidden');
          return;
        }

        if (
          (e.key === 'm' || e.key === 'M') &&
          document.activeElement !== this.el.searchInput &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey
        ) {
          this.audio.toggleMute();
          this._syncAudioUI();
        }
      });

      // Subtle hover blip on primary buttons
      document.querySelectorAll('.jrpg-btn, .jrpg-icon-btn').forEach((btn) => {
        btn.addEventListener('mouseenter', () => {
          if (!btn.disabled) this.audio.playCursor();
        });
      });
    }

    _syncAudioUI() {
      const muted = this.audio.isMuted();
      this.el.btnMute.setAttribute('aria-pressed', String(muted));
      this.el.btnMute.setAttribute(
        'title',
        muted ? 'Unmute Retro SFX (M)' : 'Mute Retro SFX (M)'
      );
      this.el.soundIconUse.setAttribute(
        'href',
        muted ? '#icon-sound-off' : '#icon-sound-on'
      );
    }

    _updateClearButton() {
      const hasText = this.el.searchInput.value.length > 0;
      this.el.btnClearSearch.classList.toggle('hidden', !hasText);
    }

    _openDropdown(query) {
      const state = this.engine.getState();
      if (state.status !== 'playing') {
        this._closeDropdown();
        return;
      }

      const matches = this.engine.searchGames(query, 15);
      this.dropdownItems = matches;
      this.activeIndex = matches.length > 0 ? 0 : -1;

      if (matches.length === 0) {
        const exactMatch = this.engine.findByExactQuery(query);
        const total = this.engine.getTotalPoolSize();
        const emptyText =
          exactMatch && this.engine.isAlreadyGuessed(exactMatch.id)
            ? `"${exactMatch.title}" was already guessed this round!`
            : `No matching unguessed JRPG found in the ${total}-game database.`;
        this.el.autocompleteList.innerHTML = `<li class="ac-empty" role="option" aria-disabled="true">${escapeHtml(emptyText)}</li>`;
      } else {
        const html = matches
          .map((game, index) => {
            const activeClass = index === this.activeIndex ? ' is-active' : '';
            return `
              <li
                class="autocomplete-item${activeClass}"
                role="option"
                data-game-id="${escapeHtml(game.id)}"
                data-index="${index}"
                aria-selected="${index === this.activeIndex ? 'true' : 'false'}"
              >
                <svg class="ac-hand" viewBox="0 0 24 16" aria-hidden="true">
                  <use href="#icon-hand"></use>
                </svg>
                <span class="ac-title">${highlightMatch(game.title, query)}</span>
                <span class="ac-meta">
                  <span class="ac-year">${game.year}</span>
                </span>
              </li>
            `;
          })
          .join('');
        this.el.autocompleteList.innerHTML = html;

        // Bind hover & click for each option
        this.el.autocompleteList.querySelectorAll('.autocomplete-item').forEach((li) => {
          li.addEventListener('mouseenter', () => {
            const idx = Number(li.dataset.index);
            if (idx !== this.activeIndex) {
              this._setActiveIndex(idx);
              this.audio.playCursor();
            }
          });
          li.addEventListener('mousedown', (e) => {
            e.preventDefault();
            const gameId = li.dataset.gameId;
            this._selectAndSubmit(gameId);
          });
        });
      }

      this.el.autocompleteList.classList.remove('hidden');
      this.el.searchInput.setAttribute('aria-expanded', 'true');
    }

    _closeDropdown() {
      this.el.autocompleteList.classList.add('hidden');
      this.el.searchInput.setAttribute('aria-expanded', 'false');
      this.activeIndex = -1;
    }

    _setActiveIndex(idx) {
      if (this.dropdownItems.length === 0) return;
      const wrapped = (idx + this.dropdownItems.length) % this.dropdownItems.length;
      this.activeIndex = wrapped;

      const items = this.el.autocompleteList.querySelectorAll('.autocomplete-item');
      items.forEach((el, i) => {
        const isActive = i === wrapped;
        el.classList.toggle('is-active', isActive);
        el.setAttribute('aria-selected', String(isActive));
        if (isActive) {
          el.scrollIntoView({ block: 'nearest' });
        }
      });
    }

    _handleSearchKeydown(e) {
      const dropdownOpen = !this.el.autocompleteList.classList.contains('hidden');

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (!dropdownOpen) {
          this._openDropdown(this.el.searchInput.value);
        } else {
          this._setActiveIndex(this.activeIndex + 1);
          this.audio.playCursor();
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (dropdownOpen) {
          this._setActiveIndex(this.activeIndex - 1);
          this.audio.playCursor();
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (dropdownOpen && this.activeIndex >= 0 && this.dropdownItems[this.activeIndex]) {
          this._selectAndSubmit(this.dropdownItems[this.activeIndex].id);
        } else {
          this._attemptSubmit();
        }
      }
    }

    _selectAndSubmit(gameId) {
      this.selectedGameId = gameId;
      this._closeDropdown();
      this._submitGameId(gameId);
    }

    _attemptSubmit() {
      const state = this.engine.getState();
      if (state.status !== 'playing') return;

      const raw = this.el.searchInput.value.trim();
      if (!raw) {
        this.audio.playInvalid();
        this._setStatus('Type or pick a JRPG from the list first!', 'error');
        return;
      }

      const exact = this.engine.findByExactQuery(raw);
      if (exact) {
        if (this.engine.isAlreadyGuessed(exact.id)) {
          this.audio.playInvalid();
          this._setStatus(`You already guessed "${exact.title}" this round! Try another JRPG.`, 'error');
          return;
        }
        this._selectAndSubmit(exact.id);
        return;
      }

      if (this.dropdownItems.length > 0) {
        const chosen = this.dropdownItems[Math.max(0, this.activeIndex)];
        if (chosen) {
          this._selectAndSubmit(chosen.id);
          return;
        }
      }

      this.audio.playInvalid();
      this._setStatus(`No unguessed JRPG matched "${raw}". Pick one from the dropdown!`, 'error');
    }

    _submitGameId(gameId) {
      const result = this.engine.submitGuess(gameId);
      if (!result.ok) {
        this.audio.playInvalid();
        if (result.reason === 'duplicate' && result.game) {
          this._setStatus(`"${result.game.title}" was already guessed this round!`, 'error');
        }
        return;
      }

      this.audio.playSelect();
      this.el.searchInput.value = '';
      this.selectedGameId = null;
      this._updateClearButton();
      this._closeDropdown();

      const guessNumber = result.state.guesses.length;
      this._appendGuessRow(result.comparison, guessNumber, true);
      this._updateHud(result.state);
      this._updateControlsForStatus(result.state);

      const clueList = [
        result.comparison.clues.year,
        result.comparison.clues.developer,
        result.comparison.clues.publisher,
        result.comparison.clues.combatStyle,
        result.comparison.clues.originalPlatform,
        result.comparison.clues.setting
      ];
      clueList.forEach((clue, i) => this.audio.playTileReveal(clue.status, i));

      if (result.state.status === 'won') {
        this._setStatus(
          `CRITICAL HIT! You solved "${result.target.title}" in ${guessNumber} ${guessNumber === 1 ? 'try' : 'tries'}!`,
          'win'
        );
        setTimeout(() => {
          this.audio.playVictory();
          this._showResultModal('won', result.target, result.state);
        }, 560);
      } else if (result.state.status === 'lost') {
        this._setStatus(
          `Out of HP! The mystery JRPG was "${result.target.title}".`,
          'error'
        );
        setTimeout(() => {
          this.audio.playDefeat();
          this._showResultModal('lost', result.target, result.state);
        }, 560);
      } else {
        setTimeout(() => this.audio.playWrongGuess(), 430);
        const left = result.state.remainingGuesses;
        this._setStatus(
          `Not "${result.comparison.game.title}"! Use the clues below — ${left} ${left === 1 ? 'try' : 'tries'} remaining.`
        );
        this.el.searchInput.focus();
      }
    }

    _handleGiveUp() {
      const state = this.engine.getState();
      if (state.status !== 'playing') return;

      const res = this.engine.giveUp();
      if (!res.ok) return;

      this._closeDropdown();
      this.audio.playDefeat();
      this._updateHud(res.state);
      this._updateControlsForStatus(res.state);
      this._setStatus(
        `You fled the battle! The mystery JRPG was "${res.target.title}".`,
        'error'
      );
      this._showResultModal('gave_up', res.target, res.state);
    }

    _handleNextQuest() {
      this.audio.playSelect();
      this._coverRequestId += 1;
      this.el.resultModal.classList.add('hidden');
      this.engine.startNextQuest();
      this.el.searchInput.value = '';
      this.selectedGameId = null;
      this._updateClearButton();
      this._renderFullState();
      this.el.searchInput.focus();
    }

    _renderFullState() {
      const state = this.engine.getState();
      const history = this.engine.getGuessHistory();

      this._updateHud(state);
      this._updateControlsForStatus(state);

      this.el.guessRows.innerHTML = '';
      history.forEach((comp, idx) => {
        this._appendGuessRow(comp, idx + 1, false);
      });

      this.el.emptyState.classList.toggle('hidden', history.length > 0);

      if (state.status === 'playing') {
        if (history.length === 0) {
          this._setStatus(
            `A mysterious JRPG blocks your path! Select any of the ${state.totalPool} classics to reveal clues.`
          );
        } else {
          const left = state.remainingGuesses;
          this._setStatus(`Quest in progress — ${left} ${left === 1 ? 'try' : 'tries'} remaining.`);
        }
      } else {
        const target = this.engine.getTarget();
        if (state.status === 'won' && target) {
          this._setStatus(`Quest complete! You identified "${target.title}". Click NEXT QUEST to continue!`, 'win');
        } else if (target) {
          this._setStatus(`Quest ended — the mystery JRPG was "${target.title}". Click NEXT QUEST to continue!`, 'error');
        }
      }
    }

    _updateHud(state) {
      this.el.statStreak.textContent = String(state.currentStreak);
      this.el.statBest.textContent = String(state.bestStreak);
      this.el.statPool.textContent = `${state.clearedCount}/${state.totalPool}`;
      this.el.questNumber.textContent = `QUEST #${state.questNumber}`;

      const pct = Math.max(0, Math.min(100, (state.remainingGuesses / state.maxGuesses) * 100));
      this.el.hpBarFill.style.width = `${pct}%`;
      this.el.hpBarFill.classList.remove('hp-warn', 'hp-danger');
      if (pct <= 25) {
        this.el.hpBarFill.classList.add('hp-danger');
      } else if (pct <= 50) {
        this.el.hpBarFill.classList.add('hp-warn');
      }
      this.el.hpNumbers.textContent = `${state.remainingGuesses} / ${state.maxGuesses}`;
      this.el.hpProgressbar.setAttribute('aria-valuenow', String(state.remainingGuesses));
    }

    _updateControlsForStatus(state) {
      const playing = state.status === 'playing';
      this.el.searchInput.disabled = !playing;
      this.el.btnSubmitGuess.disabled = !playing;
      this.el.btnGiveUp.classList.toggle('hidden', !playing);
      this.el.btnNextInline.classList.toggle('hidden', playing);
    }

    _setStatus(text, tone) {
      this.el.statusMessage.textContent = text;
      this.el.statusMessage.classList.remove('is-error', 'is-win');
      if (tone === 'error') this.el.statusMessage.classList.add('is-error');
      if (tone === 'win') this.el.statusMessage.classList.add('is-win');
    }

    _appendGuessRow(comparison, turnNumber, animate) {
      this.el.emptyState.classList.add('hidden');

      const { game, clues, isCorrect } = comparison;
      const tr = document.createElement('tr');
      if (animate && !isCorrect) {
        tr.classList.add('guess-row-shake');
      }

      const revealClass = animate ? ' is-revealing' : '';
      const delay = (i) => (animate ? ` style="animation-delay: ${i * 75}ms"` : '');

      const yearArrowHtml = clues.year.arrow
        ? `<span class="year-arrow" aria-label="Target released ${clues.year.direction}">${clues.year.arrow} ${clues.year.subhint}</span>`
        : '';

      const renderStandardTile = (clue, idx) => `
        <td class="clue-cell tile-${clue.status}${revealClass}"${delay(idx)} title="${escapeHtml(clue.tooltip)}">
          <span>${escapeHtml(clue.value)}</span>
          ${clue.subhint ? `<span class="clue-subhint">${escapeHtml(clue.subhint)}</span>` : ''}
        </td>
      `;

      tr.innerHTML = `
        <td class="cell-game">
          <div class="cell-game-inner">
            <span class="guess-index">#${turnNumber}</span>
            <span class="guess-title-text">${escapeHtml(game.title)}</span>
          </div>
        </td>
        <td class="clue-cell tile-${clues.year.status}${revealClass}"${delay(0)} title="${escapeHtml(clues.year.tooltip)}">
          <div class="year-tile-content">
            <span class="year-num">${clues.year.value}</span>
            ${yearArrowHtml}
          </div>
        </td>
        ${renderStandardTile(clues.developer, 1)}
        ${renderStandardTile(clues.publisher, 2)}
        ${renderStandardTile(clues.combatStyle, 3)}
        ${renderStandardTile(clues.originalPlatform, 4)}
        ${renderStandardTile(clues.setting, 5)}
      `;

      this.el.guessRows.appendChild(tr);

      if (animate) {
        tr.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }

    _loadRevealCoverArt(target) {
      const requestId = ++this._coverRequestId;

      // Immediately show retro placeholder cartridge card while fetching
      this.el.coverFrame.dataset.state = 'loading';
      this.el.coverImg.classList.add('hidden');
      this.el.coverImg.removeAttribute('src');
      this.el.coverImg.alt = `${target.title} cover art`;
      this.el.coverFallback.classList.remove('hidden');
      this.el.coverFallbackBadge.textContent = 'LOADING ART...';
      this.el.coverFallbackTitle.textContent = target.title;
      this.el.coverFallbackYear.textContent = String(target.year);
      this.el.coverFallbackDev.textContent = target.developer;
      this.el.coverCaption.textContent = 'SUMMONING COVER...';

      if (!this.coverLoader) {
        this._setCoverFallbackReady();
        return;
      }

      this.coverLoader.fetchCover(target).then((art) => {
        if (requestId !== this._coverRequestId) return;

        if (!art || !art.src) {
          this._setCoverFallbackReady();
          return;
        }

        const img = this.el.coverImg;
        img.onload = () => {
          if (requestId !== this._coverRequestId) return;
          this.el.coverFrame.dataset.state = 'loaded';
          this.el.coverFallback.classList.add('hidden');
          img.classList.remove('hidden');
          this.el.coverCaption.textContent = 'OFFICIAL BOX ART';
        };
        img.onerror = () => {
          if (requestId !== this._coverRequestId) return;
          this._setCoverFallbackReady();
        };
        img.src = art.src;
      });
    }

    _setCoverFallbackReady() {
      this.el.coverFrame.dataset.state = 'fallback';
      this.el.coverImg.classList.add('hidden');
      this.el.coverFallback.classList.remove('hidden');
      this.el.coverFallbackBadge.textContent = 'JRPG ARCHIVE';
      this.el.coverCaption.textContent = 'ARCHIVE CARD';
    }

    _showResultModal(outcome, target, state) {
      if (!target) return;

      this.el.resultTitle.classList.remove('is-defeat');
      if (outcome === 'won') {
        this.el.resultTitle.textContent = '★ VICTORY! ★';
        this.el.resultSubtitle.textContent = `Quest #${state.questNumber} cleared! EXP & Streak gained!`;
      } else if (outcome === 'gave_up') {
        this.el.resultTitle.textContent = 'PARTY FLED!';
        this.el.resultTitle.classList.add('is-defeat');
        this.el.resultSubtitle.textContent = 'You retreated from the encounter. Streak reset to 0.';
      } else {
        this.el.resultTitle.textContent = 'GAME OVER...';
        this.el.resultTitle.classList.add('is-defeat');
        this.el.resultSubtitle.textContent = 'Your party ran out of tries. Streak reset to 0.';
      }

      this.el.revealGameTitle.textContent = target.title;
      this.el.revealGameFlavor.textContent = target.flavor || '';

      const statPairs = [
        ['RELEASE YEAR', String(target.year)],
        ['DEVELOPER', target.developer],
        ['PUBLISHER', target.publisher],
        ['COMBAT STYLE', target.combatStyle],
        ['ORIGINAL PLATFORM', target.originalPlatform],
        ['SETTING', target.setting]
      ];

      this.el.revealStatsGrid.innerHTML = statPairs
        .map(
          ([label, val]) => `
            <div class="reveal-stat-item">
              <dt>${escapeHtml(label)}</dt>
              <dd>${escapeHtml(val)}</dd>
            </div>
          `
        )
        .join('');

      this.el.modalTries.textContent = `${state.guesses.length} / ${state.maxGuesses}`;
      this.el.modalStreak.textContent = String(state.currentStreak);
      this.el.modalBest.textContent = String(state.bestStreak);

      this._loadRevealCoverArt(target);

      this.el.resultModal.classList.remove('hidden');
      this.el.btnNextQuest.focus();
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    root.JRPGdleAppInstance = new JRPGdleApp();
  });
})(typeof window !== 'undefined' ? window : globalThis);
