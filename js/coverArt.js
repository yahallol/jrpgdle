/**
 * JRPGdle - Wikipedia Cover Art Loader (No API Key Required)
 * Fetches official box art thumbnails via Wikipedia REST Summary API,
 * with automatic fallback to MediaWiki pageimages & search APIs.
 */

(function (root) {
  'use strict';

  const REST_SUMMARY_BASE = 'https://en.wikipedia.org/api/rest_v1/page/summary/';
  const MEDIAWIKI_API = 'https://en.wikipedia.org/w/api.php';
  const FETCH_TIMEOUT_MS = 7000;

  class CoverArtLoader {
    constructor() {
      this.cache = new Map();
    }

    async _fetchJson(url) {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS) : null;
      try {
        const res = await fetch(url, {
          headers: { Accept: 'application/json' },
          signal: controller ? controller.signal : undefined
        });
        if (!res.ok) return null;
        return await res.json();
      } catch (_) {
        return null;
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    /** Primary: Wikipedia REST v1 page summary endpoint */
    async _fetchFromRestSummary(wikiTitle) {
      const encoded = encodeURIComponent(wikiTitle.replace(/\s+/g, '_'));
      const data = await this._fetchJson(`${REST_SUMMARY_BASE}${encoded}`);
      if (!data) return null;

      const thumb = data.thumbnail && data.thumbnail.source;
      const original = data.originalimage && data.originalimage.source;
      if (thumb) {
        return {
          src: thumb,
          pageUrl: (data.content_urls && data.content_urls.desktop && data.content_urls.desktop.page) || null
        };
      }
      if (original) {
        return {
          src: original,
          pageUrl: (data.content_urls && data.content_urls.desktop && data.content_urls.desktop.page) || null
        };
      }
      return null;
    }

    /** Fallback 1: MediaWiki action=query&prop=pageimages on exact title */
    async _fetchFromMediaWikiTitle(wikiTitle) {
      const params = new URLSearchParams({
        action: 'query',
        titles: wikiTitle.replace(/_/g, ' '),
        prop: 'pageimages',
        pithumbsize: '500',
        redirects: '1',
        format: 'json',
        origin: '*'
      });
      const data = await this._fetchJson(`${MEDIAWIKI_API}?${params.toString()}`);
      return this._extractFirstPageImage(data);
    }

    /** Fallback 2: MediaWiki generator=search&prop=pageimages */
    async _fetchFromMediaWikiSearch(gameTitle) {
      const params = new URLSearchParams({
        action: 'query',
        generator: 'search',
        gsrsearch: `${gameTitle} video game`,
        gsrlimit: '4',
        prop: 'pageimages',
        pithumbsize: '500',
        format: 'json',
        origin: '*'
      });
      const data = await this._fetchJson(`${MEDIAWIKI_API}?${params.toString()}`);
      return this._extractFirstPageImage(data);
    }

    _extractFirstPageImage(data) {
      const pages = data && data.query && data.query.pages;
      if (!pages) return null;
      const ordered = Object.values(pages).sort((a, b) => (a.index || 99) - (b.index || 99));
      for (const page of ordered) {
        if (page && page.thumbnail && page.thumbnail.source) {
          const encodedTitle = encodeURIComponent(String(page.title || '').replace(/\s+/g, '_'));
          return {
            src: page.thumbnail.source,
            pageUrl: encodedTitle ? `https://en.wikipedia.org/wiki/${encodedTitle}` : null
          };
        }
      }
      return null;
    }

    /**
     * Resolve cover art URL for a game object from JRPG_DATABASE.
     * Returns { src, pageUrl } or null if unavailable/offline.
     */
    async fetchCover(game) {
      if (!game) return null;
      const cacheKey = game.id || game.title;
      if (this.cache.has(cacheKey)) {
        return this.cache.get(cacheKey);
      }

      const wikiTitle = game.wikiTitle || game.title;

      let result = await this._fetchFromRestSummary(wikiTitle);
      if (!result) {
        result = await this._fetchFromMediaWikiTitle(wikiTitle);
      }
      if (!result && game.title) {
        result = await this._fetchFromMediaWikiSearch(game.title);
      }

      // Only cache successful lookups so transient offline states can retry later
      if (result && result.src) {
        this.cache.set(cacheKey, result);
      }
      return result;
    }
  }

  root.CoverArtLoader = new CoverArtLoader();
})(typeof window !== 'undefined' ? window : globalThis);
