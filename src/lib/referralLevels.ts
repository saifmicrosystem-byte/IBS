export function getReferralLevelTitle(level: number): string {
  switch (level) {
    case 1:
      return 'Academic Ambassador';
    case 2:
      return 'Senior Academic Ambassador';
    case 3:
      return 'Global Academic Ambassador';
    default:
      return `Level ${level}`;
  }
}
