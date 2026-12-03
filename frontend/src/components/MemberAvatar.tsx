import {
  MEMBER_AVATAR_PRESETS,
  type MemberAvatarPreset,
} from "../domain/types";

export interface MemberAvatarProps {
  name: string;
  avatarUrl?: string;
  preset?: MemberAvatarPreset;
  size?: "xs" | "sm" | "md" | "lg";
}

export function resolveMemberAvatarPreset(
  name: string,
  preset?: MemberAvatarPreset
): MemberAvatarPreset {
  if (preset) return preset;
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return MEMBER_AVATAR_PRESETS[hash % MEMBER_AVATAR_PRESETS.length];
}

export function getMemberInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
}

export function MemberAvatar({
  name,
  avatarUrl,
  preset,
  size = "md",
}: MemberAvatarProps) {
  const effectivePreset = resolveMemberAvatarPreset(name, preset);

  return (
    <span
      className={`hoot-avatar hoot-avatar--${size} is-${effectivePreset}`}
      aria-hidden="true"
    >
      {avatarUrl ? (
        <img src={avatarUrl} alt="" className="hoot-avatar-img" />
      ) : (
        <span className="hoot-avatar-initials">{getMemberInitials(name)}</span>
      )}
    </span>
  );
}
