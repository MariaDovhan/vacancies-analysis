export interface SeedRequirementDefinition {
  name: string;
  category: string;
  aliases: string[];
}

export const SEED_SOURCES = [
  {
    name: 'jobico',
    feedUrl: 'https://jobico.io/api/feeds/jobs.xml',
    format: 'xml',
  },
] as const;

export const SEED_CURRENCIES = ['UAH', 'USD', 'EUR'] as const;

export const SEED_EMPLOYMENT_TYPES = ['full-time', 'part-time'] as const;

export const SEED_LOCATION_FORMATS = ['remote', 'office', 'hybrid'] as const;

export const SEED_EXPERIENCES = ['Trainee', 'Junior', 'Middle', 'Senior', 'Lead'] as const;

export const SEED_PROFESSIONS = [
  'Backend Developer',
  'Frontend Developer',
  'Full Stack Developer',
  'Mobile Developer',
  'QA Engineer',
  'DevOps / Cloud Engineer',
  'Network / System Engineer',
  'Data / AI / ML Engineer',
  'Cybersecurity Specialist',
  'UI/UX / Product Designer',
  'Product Manager',
  'Project Manager',
  'Business Analyst',
  'Technical Support',
  'IT Recruiter / HR',
  'Digital Marketing / SEO',
] as const;

export const SEED_REQUIREMENTS: readonly SeedRequirementDefinition[] = [
  { name: 'TypeScript', category: 'language', aliases: ['typescript', 'ts'] },
  { name: 'JavaScript', category: 'language', aliases: ['javascript', 'js', 'ecmascript'] },
  { name: 'Python', category: 'language', aliases: ['python'] },
  { name: 'Java', category: 'language', aliases: ['java'] },
  { name: 'C#', category: 'language', aliases: ['c#', '.net', 'dotnet', 'asp.net'] },
  { name: 'C++', category: 'language', aliases: ['c++', 'c/c++', 'cpp'] },
  { name: 'PHP', category: 'language', aliases: ['php'] },
  { name: 'Go', category: 'language', aliases: ['golang'] },
  { name: 'SQL', category: 'language', aliases: ['sql', 't-sql', 'pl/sql'] },
  { name: 'Node.js', category: 'framework', aliases: ['node.js', 'nodejs'] },
  { name: 'NestJS', category: 'framework', aliases: ['nestjs', 'nest.js'] },
  { name: 'React', category: 'framework', aliases: ['react', 'react.js', 'reactjs'] },
  { name: 'Vue.js', category: 'framework', aliases: ['vue.js', 'vuejs', 'vue'] },
  { name: 'Angular', category: 'framework', aliases: ['angular'] },
  { name: 'Next.js', category: 'framework', aliases: ['next.js', 'nextjs'] },
  { name: 'Spring', category: 'framework', aliases: ['spring boot', 'spring'] },
  { name: 'Django', category: 'framework', aliases: ['django'] },
  { name: 'FastAPI', category: 'framework', aliases: ['fastapi'] },
  { name: 'PostgreSQL', category: 'database', aliases: ['postgresql', 'postgres'] },
  { name: 'MySQL', category: 'database', aliases: ['mysql'] },
  { name: 'MongoDB', category: 'database', aliases: ['mongodb', 'mongo'] },
  { name: 'Redis', category: 'database', aliases: ['redis'] },
  { name: 'Oracle', category: 'database', aliases: ['oracle db', 'oracle'] },
  { name: 'Docker', category: 'cloud_devops', aliases: ['docker'] },
  { name: 'Kubernetes', category: 'cloud_devops', aliases: ['kubernetes', 'k8s'] },
  { name: 'AWS', category: 'cloud_devops', aliases: ['aws', 'amazon web services'] },
  { name: 'Azure', category: 'cloud_devops', aliases: ['azure', 'microsoft azure'] },
  { name: 'GCP', category: 'cloud_devops', aliases: ['gcp', 'google cloud'] },
  { name: 'Linux', category: 'cloud_devops', aliases: ['linux', 'ubuntu', 'centos'] },
  {
    name: 'CI/CD',
    category: 'cloud_devops',
    aliases: ['ci/cd', 'github actions', 'gitlab ci', 'jenkins'],
  },
  { name: 'Terraform', category: 'cloud_devops', aliases: ['terraform'] },
  { name: 'Git', category: 'tool', aliases: ['git'] },
  { name: 'REST API', category: 'architecture', aliases: ['rest api', 'restful', 'rest'] },
  { name: 'GraphQL', category: 'architecture', aliases: ['graphql'] },
  { name: 'Microservices', category: 'architecture', aliases: ['microservices', 'мікросервіси'] },
  { name: 'Kafka', category: 'messaging', aliases: ['kafka', 'apache kafka'] },
  { name: 'RabbitMQ', category: 'messaging', aliases: ['rabbitmq'] },
  { name: 'Agile / Scrum', category: 'methodology', aliases: ['agile', 'scrum', 'kanban'] },
  { name: 'Jira', category: 'tool', aliases: ['jira'] },
  { name: 'Figma', category: 'tool', aliases: ['figma'] },
  { name: 'SEO', category: 'marketing', aliases: ['seo'] },
  { name: 'Google Analytics', category: 'marketing', aliases: ['google analytics', 'ga4'] },
];
