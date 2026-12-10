import { ArrowUpRight } from 'lucide-react';
import { getGitHubContributions, githubUsername } from 'app/lib/github-contributions';

import { GitHubCalendar } from './github-calendar';

export async function GitHubActivity() {
  const days = await getGitHubContributions();

  return (
    <section aria-labelledby="github-activity" className="my-16">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 id="github-activity" className="text-lg font-semibold tracking-tight">GitHub</h2>
        <a
          href={`https://github.com/${githubUsername}`}
          className="flex items-center gap-1.5 rounded-sm text-sm text-neutral-600 transition-colors hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-4 dark:text-neutral-400 dark:hover:text-neutral-100"
        >
          <img src="/github-invertocat.svg" alt="" width={16} height={16} className="dark:invert" />
          {githubUsername}
          <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
        </a>
      </div>
      <div className="github-calendar">
        {days ? (
          <GitHubCalendar days={days} />
        ) : (
          <p className="text-sm text-neutral-600 dark:text-neutral-400">Activity is temporarily unavailable. <a href={`https://github.com/${githubUsername}`} className="underline underline-offset-4">View it on GitHub</a>.</p>
        )}
      </div>
    </section>
  );
}
