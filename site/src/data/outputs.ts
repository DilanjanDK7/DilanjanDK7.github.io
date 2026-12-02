// Talks, posters, abstracts and contributions shown on /cv/#publications.
// Sources use the author's full name; on this site only the role is shown (first author, presenter, etc.).

export type OutputType = 'Conference paper' | 'Talk' | 'Poster' | 'Abstract' | 'Presentation' | 'Software';

export interface Output {
  title: string;
  type: OutputType;
  /** Event or venue, as it should read on the page. */
  venue: string;
  /** Human-readable date, e.g. "Mar 2026". */
  date: string;
  year: number;
  role: string;
  /** Other contributors, initials + surname. Omit when unknown or sole-authored. */
  with?: string;
  /** Public record of the work; omit when there is none yet. */
  href?: string;
  linkLabel?: string;
  note?: string;
}

export interface OutputGroup {
  id: string;
  title: string;
  description: string;
  items: Output[];
}

export const outputGroups: OutputGroup[] = [
  {
    id: 'neuroscience',
    title: 'Papers, talks & posters',
    description: 'Computational neuroscience, EEG machine learning, and physics-informed modelling.',
    items: [
      {
        title: 'MT-WAN: Implicit Window Supervision for Phase-Aware EEG Pain Decoding via Multi-Task Learning',
        type: 'Conference paper',
        venue: 'IEEE EMBC 2026, Toronto · poster Tu.P22.C-67',
        date: 'Jul 2026',
        year: 2026,
        role: 'First author',
        with: 'A. Satsangi, G. Pellegrino, A. Soddu, A. Narayan',
        href: 'https://cmsworkshops.com/EMBC2026/view_paper.php?PaperNum=4043&SessionID=1153',
        linkLabel: 'Conference listing',
        note: 'A multi-task CNN-BiLSTM that uses EEG temporal phase as an auxiliary training signal, so no phase labels are needed at inference.',
      },
      {
        title: 'Neural Information Integration Reflects Individual Differences in Inhibitory Control',
        type: 'Poster',
        venue: 'OHBM 2026 Annual Meeting, Bordeaux, France',
        date: 'Jun 2026',
        year: 2026,
        role: 'First author',
      },
      {
        title: 'Toward Objective Pain Monitoring: Evaluating Machine-Learning and Deep-Learning Models for Raw EEG-Based Pain Detection',
        type: 'Talk',
        venue: 'kNOw-PAIN Conference, Western University',
        date: 'Mar 2026',
        year: 2026,
        role: 'First author · co-presenter',
        with: 'A. Satsangi, G. Pellegrino, A. Soddu, A. Narayan',
        href: 'https://static1.squarespace.com/static/6695416ac4497647cd77f197/t/69c4b9361e30673dc6481298/1774500150276/Book+of+Abstracts.pdf',
        linkLabel: 'Book of abstracts (PDF)',
        note: 'Benchmarks classical and deep-learning models for pain detection from raw EEG with subject-wise validation; hybrid and transformer-based models performed best.',
      },
      {
        title: 'Quasi-Instantaneous Neural Excitability (QINe): A Multiscale fMRI Framework Applied to Healthy, Anesthesia, and Epilepsy Cohorts',
        type: 'Talk',
        venue: 'Western Epilepsy Research Day (WERD)',
        date: '2026',
        year: 2026,
        role: 'First author',
        href: 'https://www.schulich.uwo.ca/werg/events/Long-Agenda_WERD2026.pdf',
        linkLabel: 'Event agenda (PDF)',
        note: 'A multiscale fMRI framework for estimating moment-to-moment neural excitability, applied across healthy, anaesthesia, and epilepsy cohorts.',
      },
      {
        title: 'A Containerized, Tissue-Resolved Pipeline for Reproducible Biomarker Extraction in Resting-State fMRI for Epilepsy',
        type: 'Poster',
        venue: 'Western Epilepsy Research Day (WERD)',
        date: '2026',
        year: 2026,
        role: 'First author',
        href: 'https://www.schulich.uwo.ca/werg/events/Long-Agenda_WERD2026.pdf',
        linkLabel: 'Event agenda (PDF)',
        note: 'A containerised workflow that extracts resting-state fMRI biomarkers separately by tissue type, built for reproducible epilepsy research.',
      },
      {
        title: 'Quantifying Consciousness and Inhibitory Control: An Integrated Information Theory Approach to Neural Dynamics in Go/NoGo Tasks',
        type: 'Poster',
        venue: 'Canadian Association of Physicists (CAP) Congress, Western University',
        date: 'May 2024',
        year: 2024,
        role: 'First author',
        href: 'https://indico.global/event/440/contributions/10637/',
        linkLabel: 'Abstract',
        note: 'Applies Integrated Information Theory to EEG recorded during Go/NoGo tasks to relate network integration to inhibitory-control performance.',
      },
      {
        title: 'A Physics-Inspired Probabilistic Model of Neuroimaging Data Analysis and Modelling',
        type: 'Poster',
        venue: 'Canadian Association of Physicists (CAP) Congress, Western University',
        date: 'May 2024',
        year: 2024,
        role: 'First author',
        href: 'https://indico.global/event/440/contributions/10847/',
        linkLabel: 'Abstract',
        note: 'A quantum-mechanics-inspired model of EEG network dynamics, extended with physics-informed neural networks.',
      },
      {
        title: 'Physics-Informed Probabilistic Approach to Analyzing and Modeling Neuroimaging Data',
        type: 'Abstract',
        venue: 'Centre de recherches mathématiques (CRM), student abstracts',
        date: '2023',
        year: 2023,
        role: 'Presenting author',
        href: 'https://www.crmath.ca/en/page-calendrier/students-abstracts-2023-inferring/',
        linkLabel: 'Abstract',
        note: 'Introduces a quantum-inspired framework for tracking resting-state network dynamics from source-localised EEG.',
      },
    ],
  },
  {
    id: 'contributions',
    title: 'Open-science contributions',
    description: 'Collaborative tools built with the research community.',
    items: [
      {
        title: 'Functional Atlas Explorer',
        type: 'Software',
        venue: 'Western Brainhack 2022 · Open Science Award (team)',
        date: '2022',
        year: 2022,
        role: 'Contributor',
        href: 'https://www.caroline-nettekoven.com/post/functional-explorer/',
        linkLabel: 'Project write-up',
        note: 'An interactive explorer for functional brain atlases, built during Western Brainhack.',
      },
    ],
  },
  {
    id: 'instrumentation',
    title: 'Earlier research · optical instrumentation',
    description: 'Physics work on low-cost spectroscopy for biomedical sensing.',
    items: [
      {
        title: 'Designing and Construction of a Custom-Built Raman Spectrophotometer at a Modest Budget to Detect CKDu-Related Biomarkers Using SERS Substrates',
        type: 'Presentation',
        venue: 'American Chemical Society (ACS) meeting',
        date: 'Mar 2022',
        year: 2022,
        role: 'Presenter',
        href: 'https://acs.digitellinc.com/b/sp/dilanjan-diyabalanage-203760',
        linkLabel: 'ACS listing',
      },
      {
        title: 'Designing and Construction of a Research Grade Raman Spectrophotometer on a Budget',
        type: 'Abstract',
        venue: 'Annual Research Symposium, University of Colombo',
        date: '2021',
        year: 2021,
        role: 'Co-author',
        with: 'D. Rodrigo, S. Jayawardhana, H. H. E. Jayaweera, et al.',
        href: 'https://archive.cmb.ac.lk/items/7df34f63-1b32-41bd-939e-530f9333739a',
        linkLabel: 'Proceedings record',
        note: 'An in-house Raman spectrophotometer with 532 nm and 785 nm excitation, built at a fraction of the cost of commercial instruments.',
      },
    ],
  },
];

export const outputCount = outputGroups.reduce((n, g) => n + g.items.length, 0);
