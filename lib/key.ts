export const KEY_HEADER = "x-anthropic-key";

export const looksLikeKey = (key: string) => /^sk-ant-[\w-]{20,}$/.test(key);
