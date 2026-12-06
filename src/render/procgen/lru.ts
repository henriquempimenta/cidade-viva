/**
 * Cache LRU mínimo sobre `Map` (que preserva a ordem de inserção): `get` renova a entrada
 * (vai para o fim) e, ao passar do limite, sai a usada há mais tempo (a do começo).
 */
export class LruCache<K, V> {
  private map = new Map<K, V>();

  constructor(private limit: number) {}

  get max(): number {
    return this.limit;
  }

  get size(): number {
    return this.map.size;
  }

  has(key: K): boolean {
    return this.map.has(key);
  }

  /** Lê e marca como usada recentemente. */
  get(key: K): V | undefined {
    const v = this.map.get(key);
    if (v !== undefined) {
      this.map.delete(key);
      this.map.set(key, v);
    }
    return v;
  }

  /** Lê sem alterar a ordem. */
  peek(key: K): V | undefined {
    return this.map.get(key);
  }

  set(key: K, value: V): this {
    this.map.delete(key);
    this.map.set(key, value);
    this.trim();
    return this;
  }

  delete(key: K): boolean {
    return this.map.delete(key);
  }

  clear(): void {
    this.map.clear();
  }

  /** Muda o limite (≥ 0), descartando as entradas mais antigas se preciso. */
  resize(limit: number): void {
    this.limit = Math.max(0, Math.floor(limit));
    this.trim();
  }

  /** Chaves da menos para a mais recentemente usada. */
  keys(): K[] {
    return [...this.map.keys()];
  }

  private trim(): void {
    while (this.map.size > this.limit) this.map.delete(this.map.keys().next().value as K);
  }
}
