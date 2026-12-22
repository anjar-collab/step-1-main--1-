import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function getAvatarUrl(user?: { user_metadata?: Record<string, unknown> } | null): string | null {
  const meta = user?.user_metadata;
  if (!meta) return null;
  const url = meta["avatar_url"] ?? meta["picture"] ?? meta["avatar"];
  return typeof url === "string" && url.trim().length > 0 ? url : null;
}
