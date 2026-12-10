export const githubUsername = 'ummahusla';

export type ContributionDay = { date: string; count: number; level: number };

export async function getGitHubContributions(): Promise<ContributionDay[] | null> {
  try {
    const response = await fetch(
      `https://github-contributions-api.jogruber.de/v4/${githubUsername}?y=last`,
      { next: { revalidate: 3600 }, signal: AbortSignal.timeout(8000) }
    );
    if (!response.ok) throw new Error(`Contribution API returned ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data.contributions) || data.contributions.length < 1 ||
      !data.contributions.every((day: ContributionDay) =>
        /^\d{4}-\d{2}-\d{2}$/.test(day.date) &&
        Number.isFinite(Date.parse(day.date)) &&
        Number.isInteger(day.count) && day.count >= 0 &&
        Number.isInteger(day.level) && day.level >= 0 && day.level <= 4
      )) throw new Error('Invalid contribution data');
    return data.contributions.sort((a: ContributionDay, b: ContributionDay) => a.date.localeCompare(b.date));
  } catch (error) {
    console.error('Unable to load GitHub contributions:', error);
    return null;
  }
}
