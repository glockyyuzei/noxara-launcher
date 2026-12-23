import { useEffect, useState } from "react";
import type { AccountRecord } from "@shared/types/ipc";

export function AccountAvatar({
  account,
  size = 32,
  className = "",
  onError,
}: {
  account: Pick<AccountRecord, "username" | "uuid" | "avatarUrl"> | null;
  size?: number;
  className?: string;
  /** Invoked when the avatar image fails to load (e.g. the URL went stale) so the
   * caller can refresh the account's profile and try again. */
  onError?: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const avatarUrl = account?.avatarUrl ?? null;

  // A refreshed profile brings a new URL — reset any failed state so it retries.
  useEffect(() => {
    setFailed(false);
  }, [avatarUrl]);

  if (!account) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`rounded bg-noxara-elevated border border-noxara-border flex items-center justify-center text-noxara-muted shrink-0 ${className}`}
      >
        ?
      </div>
    );
  }

  // Only render an <img> while we have a URL and it hasn't failed. A failed image
  // immediately swaps to the initial fallback so the UI never shows a broken image.
  if (avatarUrl && !failed) {
    return (
      <img
        key={avatarUrl}
        src={avatarUrl}
        alt={`${account.username} avatar`}
        referrerPolicy="no-referrer"
        decoding="async"
        loading="lazy"
        onError={() => {
          setFailed(true);
          onError?.();
        }}
        style={{ width: size, height: size }}
        className={`rounded object-cover border border-noxara-border shrink-0 ${className}`}
      />
    );
  }

  return (
    <div
      style={{ width: size, height: size }}
      className={`yz-avatar flex items-center justify-center font-semibold shrink-0 ${className}`}
    >
      <span className="text-sm">{account.username.slice(0, 1).toUpperCase()}</span>
    </div>
  );
}
