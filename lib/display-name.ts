type DisplayNameInput = {
  readonly loginId?: string | null;
  readonly name?: string | null;
};

export function resolveDisplayName({ loginId, name }: DisplayNameInput) {
  for (const value of [name, loginId]) {
    const candidate = value?.trim();
    if (candidate && !candidate.includes("@")) return candidate;
  }
  return "이름 미등록";
}
