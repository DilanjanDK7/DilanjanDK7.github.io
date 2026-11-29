import raw from './projects.json';

export type Category = 'neuroimaging' | 'eeg-ml' | 'software';

export interface Project {
  key: string;
  title: string;
  description: string;
  link: string;
  image: string;
  tags: string[];
  category: Category;
  featured?: boolean;
  status?: 'in-progress';
}

export const categories: { id: Category; label: string }[] = [
  { id: 'neuroimaging', label: 'Neuroimaging' },
  { id: 'eeg-ml', label: 'EEG & ML' },
  { id: 'software', label: 'Software' },
];

export const projects = raw as Project[];
export const published = projects.filter((p) => p.status !== 'in-progress');
export const inProgress = projects.filter((p) => p.status === 'in-progress');

/** `/projects/epiflow/` -> `epiflow` */
export const slugOf = (p: Project) => p.link.replace(/^\/projects\/|\/$/g, '');

/** 1200×630 social preview generated for each project (see public/assets/images/og/). */
export const ogImageOf = (p: Project) => `/assets/images/og/${slugOf(p)}.jpg`;

export const findBySlug = (slug: string) => projects.find((p) => slugOf(p) === slug);

/** Previous/next published project, wrapping around, for detail-page navigation. */
export function neighboursOf(slug: string) {
  const i = published.findIndex((p) => slugOf(p) === slug);
  if (i === -1) return { prev: undefined, next: undefined };
  const n = published.length;
  return { prev: published[(i - 1 + n) % n], next: published[(i + 1) % n] };
}
