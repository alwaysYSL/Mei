import { Capacitor, CapacitorHttp } from "@capacitor/core";
import { App } from "@capacitor/app";
import { Clipboard } from "@capacitor/clipboard";
import { KeepAwake } from "@capacitor-community/keep-awake";
import { SecureStoragePlugin } from "capacitor-secure-storage-plugin";

export const isNative = Capacitor.isNativePlatform();

export interface Outcome<T = unknown> {
  ok: boolean;
  value?: T;
  error?: string;
  ms: number;
}

export async function attempt<T>(fn: () => Promise<T>): Promise<Outcome<T>> {
  const t0 = performance.now();
  try {
    const value = await fn();
    return { ok: true, value, ms: Math.round(performance.now() - t0) };
  } catch (e) {
    const err = e as Error;
    return { ok: false, error: `${err.name ?? "Error"}: ${err.message ?? String(e)}`, ms: Math.round(performance.now() - t0) };
  }
}

export const appInfo = () => attempt(() => App.getInfo());

export async function copyText(text: string) {
  if (isNative) return attempt(() => Clipboard.write({ string: text }));
  return attempt(() => navigator.clipboard.writeText(text));
}

export const keepAwake = () => attempt(() => KeepAwake.keepAwake());
export const allowSleep = () => attempt(() => KeepAwake.allowSleep());

export const secure = {
  set: (key: string, value: string) => attempt(() => SecureStoragePlugin.set({ key, value })),
  get: (key: string) => attempt(async () => (await SecureStoragePlugin.get({ key })).value),
  remove: (key: string) => attempt(() => SecureStoragePlugin.remove({ key })),
  keys: () => attempt(async () => (await SecureStoragePlugin.keys()).value),
};

export function nativeGet(url: string, headers: Record<string, string> = {}) {
  return attempt(async () => {
    const res = await CapacitorHttp.get({ url, headers, connectTimeout: 20000, readTimeout: 20000 });
    return { status: res.status, data: res.data as unknown };
  });
}

export { App };
