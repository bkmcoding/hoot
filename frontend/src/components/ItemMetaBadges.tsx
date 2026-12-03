import type { MemberAvatarPreset } from "../domain/types";
import { MemberAvatar } from "./MemberAvatar";

export interface ItemMetaBadgesProps {
  brand?: string;
  aisle?: string;
  store?: string;
  member?: string;
  memberAvatarUrl?: string;
  memberAvatarPreset?: MemberAvatarPreset;
  specs?: Array<string | null | undefined>;
}

/**
 * Renders categorized item metadata with distinct boxed tags for aisle, store,
 * and optional household member assignment alongside concise tabular specs.
 */
export function ItemMetaBadges({
  brand,
  aisle,
  store,
  member,
  memberAvatarUrl,
  memberAvatarPreset,
  specs = [],
}: ItemMetaBadgesProps) {
  const cleanSpecs = specs.filter(
    (entry): entry is string => Boolean(entry && entry.trim())
  );

  if (!brand && !aisle && !store && !member && cleanSpecs.length === 0) {
    return null;
  }

  return (
    <div className="hoot-meta-row" data-testid="item-meta-badges">
      {aisle && (
        <span className="hoot-meta-chip is-aisle" title={`Aisle / category: ${aisle}`}>
          {aisle}
        </span>
      )}
      {member && (
        <span className="hoot-meta-chip is-member" title={`Assigned to: ${member}`}>
          <MemberAvatar
            name={member}
            avatarUrl={memberAvatarUrl}
            preset={memberAvatarPreset}
            size="xs"
          />
          <span>For {member}</span>
        </span>
      )}
      {store && (
        <span className="hoot-meta-chip is-store" title={`Preferred store: ${store}`}>
          <svg
            className="hoot-meta-chip-icon"
            viewBox="0 0 12 12"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M6 1.5C4.2 1.5 2.75 2.9 2.75 4.65C2.75 7.1 6 10.5 6 10.5C6 10.5 9.25 7.1 9.25 4.65C9.25 2.9 7.8 1.5 6 1.5Z"
              stroke="currentColor"
              strokeWidth="1.25"
              strokeLinejoin="round"
            />
            <circle cx="6" cy="4.65" r="1.05" fill="currentColor" />
          </svg>
          {store}
        </span>
      )}
      {brand && (
        <span className="hoot-meta-chip is-brand" title={`Brand: ${brand}`}>
          {brand}
        </span>
      )}
      {cleanSpecs.length > 0 && (
        <span className="hoot-meta-specs tabular-nums">
          {cleanSpecs.join(" · ")}
        </span>
      )}
    </div>
  );
}
