/**
 * Loads and caches static assets: JSON data (question bank), decoded audio
 * buffers and procedural texture factories. All paths resolve against the
 * document base so the production build works from any sub-directory.
 */
export class AssetManager {
  constructor({ baseUrl } = {}) {
    this.baseUrl = baseUrl || (typeof document !== 'undefined' ? document.baseURI : 'http://localhost/');
    this.jsonCache = new Map();
    this.audioBuffers = new Map();
    this.textures = new Map();
    this.jsonPending = new Map();
    this.audioPending = new Map();
  }

  url(path) {
    try {
      return new URL(path, this.baseUrl).href;
    } catch {
      return path;
    }
  }

  async loadJSON(path) {
    const url = this.url(path);
    if (this.jsonCache.has(url)) return this.jsonCache.get(url);
    if (this.jsonPending.has(url)) return this.jsonPending.get(url);
    const promise = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`No se pudo cargar ${path} (${res.status})`);
        return res.json();
      })
      .then((data) => {
        this.jsonCache.set(url, data);
        this.jsonPending.delete(url);
        return data;
      })
      .catch((err) => {
        this.jsonPending.delete(url);
        throw err;
      });
    this.jsonPending.set(url, promise);
    return promise;
  }

  async loadAudioBuffer(url, audioContext) {
    if (this.audioBuffers.has(url)) return this.audioBuffers.get(url);
    if (this.audioPending.has(url)) return this.audioPending.get(url);
    const promise = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`Audio ${url} (${res.status})`);
        return res.arrayBuffer();
      })
      .then((data) => audioContext.decodeAudioData(data))
      .then((buffer) => {
        this.audioBuffers.set(url, buffer);
        this.audioPending.delete(url);
        return buffer;
      })
      .catch((err) => {
        this.audioPending.delete(url);
        throw err;
      });
    this.audioPending.set(url, promise);
    return promise;
  }

  /** Lazily build (and cache) a procedural texture by key. */
  texture(key, factory) {
    if (!this.textures.has(key)) this.textures.set(key, factory());
    return this.textures.get(key);
  }

  get cachedTextureCount() {
    return this.textures.size;
  }

  dispose() {
    for (const tex of this.textures.values()) tex.dispose?.();
    this.textures.clear();
    this.audioBuffers.clear();
    this.jsonCache.clear();
  }
}
