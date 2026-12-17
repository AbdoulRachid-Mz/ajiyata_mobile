import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";

const RATES_CACHE_KEY = "exchange_rates_cache";
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24h

interface RatesCache {
  base: string;
  rates: Record<string, number>;
  fetchedAt: string; // ISO string
}

export interface RatesStatus {
  cache: RatesCache | null;
  /** Convenience mirror of cache.rates ({} when unavailable). */
  rates: Record<string, number>;
  /** Where the rates came from: fresh API fetch, cache fallback, or none. */
  source: "api" | "cache" | "none";
  /** True when no usable rates exist at all (offline+empty cache, or API down). */
  ratesUnavailable: boolean;
  /** True when rates come from cache past the TTL / while offline. */
  isStale: boolean;
  isOffline: boolean;
}

export { calcCrossRate } from "@/lib/finance/exchange-rate-math";
import { calcCrossRate } from "@/lib/finance/exchange-rate-math";

export class ExchangeRateService {
  private static instance: ExchangeRateService;

  private constructor() {}

  static getInstance(): ExchangeRateService {
    if (!ExchangeRateService.instance) {
      ExchangeRateService.instance = new ExchangeRateService();
    }
    return ExchangeRateService.instance;
  }

  async fetchAndCache(baseCurrency: string): Promise<RatesCache | null> {
    try {
      const response = await fetch(`https://open.er-api.com/v6/latest/${baseCurrency}`);
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      const data = await response.json();
      if (data.result === "success") {
        const cacheData: RatesCache = {
          base: baseCurrency,
          rates: data.rates,
          fetchedAt: new Date().toISOString(),
        };
        await AsyncStorage.setItem(`${RATES_CACHE_KEY}_${baseCurrency}`, JSON.stringify(cacheData));
        return cacheData;
      }
      return null;
    } catch (error) {
      console.error("Failed to fetch exchange rates:", error);
      return null;
    }
  }

  async loadFromCache(baseCurrency: string): Promise<RatesCache | null> {
    try {
      const cachedString = await AsyncStorage.getItem(`${RATES_CACHE_KEY}_${baseCurrency}`);
      if (cachedString) {
        return JSON.parse(cachedString) as RatesCache;
      }
      return null;
    } catch (error) {
      console.error("Failed to load exchange rates from cache:", error);
      return null;
    }
  }

  /**
   * Full status resolution (Phase 9):
   * - online + fetch OK      -> fresh rates, isStale=false
   * - offline + cache        -> cached rates, isStale=true (+warning in UI)
   * - offline + no cache     -> ratesUnavailable=true, cache=null
   * - API down + cache       -> cached rates, isStale reflects TTL age
   * - API down + no cache    -> ratesUnavailable=true
   */
  async getRatesWithStatus(baseCurrency: string): Promise<RatesStatus> {
    const cachedData = await this.loadFromCache(baseCurrency);
    const now = Date.now();
    const cachedAgeStale = cachedData
      ? now - new Date(cachedData.fetchedAt).getTime() > CACHE_TTL_MS
      : true;

    const net = await NetInfo.fetch().catch(() => null);
    const isOffline = !net?.isConnected;

    if (!isOffline) {
      const fresh = await this.fetchAndCache(baseCurrency);
      if (fresh) {
        return {
          cache: fresh,
          rates: fresh.rates,
          source: "api",
          ratesUnavailable: false,
          isStale: false,
          isOffline: false,
        };
      }
      // API unavailable: fall back to cache if any.
      if (cachedData) {
        return {
          cache: cachedData,
          rates: cachedData.rates,
          source: "cache",
          ratesUnavailable: false,
          isStale: cachedAgeStale,
          isOffline: false,
        };
      }
      return {
        cache: null,
        rates: {},
        source: "none",
        ratesUnavailable: true,
        isStale: true,
        isOffline: false,
      };
    }

    if (cachedData) {
      return {
        cache: cachedData,
        rates: cachedData.rates,
        source: "cache",
        ratesUnavailable: false,
        isStale: true,
        isOffline: true,
      };
    }
    return {
      cache: null,
      rates: {},
      source: "none",
      ratesUnavailable: true,
      isStale: true,
      isOffline: true,
    };
  }

  /** Legacy API kept for existing callers. */
  async getRates(baseCurrency: string): Promise<RatesCache | null> {
    const status = await this.getRatesWithStatus(baseCurrency);
    return status.cache;
  }

  async refreshIfOnline(baseCurrency: string): Promise<void> {
    const state = await NetInfo.fetch();
    if (state.isConnected) {
      await this.fetchAndCache(baseCurrency);
    }
  }

  /**
   * Legacy convert kept for compat. Rates fetched by this service use
   * `from` as base, hence base=from. Returns null when impossible.
   */
  convert(
    amount: number,
    from: string,
    to: string,
    rates: Record<string, number>,
    base: string = from
  ): number | null {
    return calcCrossRate(amount, from, to, rates, base);
  }

  getCurrencies(rates: Record<string, number>): string[] {
    return Object.keys(rates).sort();
  }
}

export const exchangeRateService = ExchangeRateService.getInstance();
