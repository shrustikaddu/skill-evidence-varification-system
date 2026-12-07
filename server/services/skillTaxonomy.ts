export interface SkillSpec {
  canonical: string;
  normalized: string;
  category: string;
  patterns: RegExp[];
}

export const SKILL_TAXONOMY: SkillSpec[] = [
  { canonical: 'Python', normalized: 'python', category: 'Programming Languages', patterns: [/\bpython\b/gi, /\bpython3\b/gi, /\bpy\b/gi] },
  { canonical: 'JavaScript', normalized: 'javascript', category: 'Programming Languages', patterns: [/\bjavascript\b/gi, /\becmascript\b/gi, /\bes6\b/gi, /\bjs\b/gi] },
  { canonical: 'TypeScript', normalized: 'typescript', category: 'Programming Languages', patterns: [/\btypescript\b/gi, /\btsx\b/gi] },
  { canonical: 'Java', normalized: 'java', category: 'Programming Languages', patterns: [/\bjava\b/gi, /\bjdk\b/gi, /\bjvm\b/gi] },
  { canonical: 'C++', normalized: 'cpp', category: 'Programming Languages', patterns: [/c\+\+/gi, /\bcpp\b/gi] },
  { canonical: 'C', normalized: 'c', category: 'Programming Languages', patterns: [/(?<![a-zA-Z0-9+#])c(?![a-zA-Z0-9+#/])/gi, /\bansi c\b/gi, /\bgcc\b/gi] },
  { canonical: 'Go', normalized: 'go', category: 'Programming Languages', patterns: [/\bgolang\b/gi, /\bgo\s+(?:programming|language|backend|api|mod)\b/gi] },
  { canonical: 'Rust', normalized: 'rust', category: 'Programming Languages', patterns: [/\brust\b/gi, /\bcargo\b/gi] },
  { canonical: 'SQL', normalized: 'sql', category: 'Databases', patterns: [/\bsql\b/gi, /\bpl\/sql\b/gi, /\btsql\b/gi] },
  { canonical: 'React', normalized: 'react', category: 'Frontend', patterns: [/\breact\b/gi, /\breact\.js\b/gi, /\breactjs\b/gi] },
  { canonical: 'Next.js', normalized: 'nextjs', category: 'Frontend', patterns: [/\bnext\.js\b/gi, /\bnextjs\b/gi] },
  { canonical: 'Angular', normalized: 'angular', category: 'Frontend', patterns: [/\bangular\b/gi, /\bangularjs\b/gi] },
  { canonical: 'Vue.js', normalized: 'vuejs', category: 'Frontend', patterns: [/\bvue\.js\b/gi, /\bvuejs\b/gi, /\bvue\b/gi] },
  { canonical: 'Tailwind CSS', normalized: 'tailwindcss', category: 'Frontend', patterns: [/\btailwind\b/gi, /\btailwindcss\b/gi, /\btailwind css\b/gi] },
  { canonical: 'HTML/CSS', normalized: 'htmlcss', category: 'Frontend', patterns: [/\bhtml5?\b/gi, /\bcss3?\b/gi] },
  { canonical: 'Node.js', normalized: 'nodejs', category: 'Backend', patterns: [/\bnode\.js\b/gi, /\bnodejs\b/gi] },
  { canonical: 'Express.js', normalized: 'expressjs', category: 'Backend', patterns: [/\bexpress\.js\b/gi, /\bexpressjs\b/gi] },
  { canonical: 'FastAPI', normalized: 'fastapi', category: 'Backend', patterns: [/\bfastapi\b/gi] },
  { canonical: 'Django', normalized: 'django', category: 'Backend', patterns: [/\bdjango\b/gi] },
  { canonical: 'Flask', normalized: 'flask', category: 'Backend', patterns: [/\bflask\b/gi] },
  { canonical: 'Spring Boot', normalized: 'springboot', category: 'Backend', patterns: [/\bspring\s*boot\b/gi, /\bspringboot\b/gi] },
  { canonical: 'GraphQL', normalized: 'graphql', category: 'Backend', patterns: [/\bgraphql\b/gi] },
  { canonical: 'REST API', normalized: 'restapi', category: 'Backend', patterns: [/\brest\s*api\b/gi, /\brestful\b/gi] },
  { canonical: 'PostgreSQL', normalized: 'postgresql', category: 'Databases', patterns: [/\bpostgresql\b/gi, /\bpostgres\b/gi, /\bpsycopg\b/gi] },
  { canonical: 'MySQL', normalized: 'mysql', category: 'Databases', patterns: [/\bmysql\b/gi] },
  { canonical: 'MongoDB', normalized: 'mongodb', category: 'Databases', patterns: [/\bmongodb\b/gi, /\bmongoose\b/gi] },
  { canonical: 'Redis', normalized: 'redis', category: 'Databases', patterns: [/\bredis\b/gi] },
  { canonical: 'Supabase', normalized: 'supabase', category: 'Databases', patterns: [/\bsupabase\b/gi] },
  { canonical: 'SQLAlchemy', normalized: 'sqlalchemy', category: 'Backend', patterns: [/\bsqlalchemy\b/gi, /\balembic\b/gi] },
  { canonical: 'Docker', normalized: 'docker', category: 'Cloud & DevOps', patterns: [/\bdocker\b/gi, /\bdockerfile\b/gi] },
  { canonical: 'Kubernetes', normalized: 'kubernetes', category: 'Cloud & DevOps', patterns: [/\bkubernetes\b/gi, /\bk8s\b/gi] },
  { canonical: 'AWS', normalized: 'aws', category: 'Cloud & DevOps', patterns: [/\baws\b/gi, /\bamazon web services\b/gi, /\bec2\b/gi, /\bs3\b/gi] },
  { canonical: 'Google Cloud', normalized: 'gcp', category: 'Cloud & DevOps', patterns: [/\bgcp\b/gi, /\bgoogle cloud\b/gi] },
  { canonical: 'Git', normalized: 'git', category: 'Cloud & DevOps', patterns: [/\bgit\b/gi, /\bgithub\b/gi] },
  { canonical: 'CI/CD', normalized: 'cicd', category: 'Cloud & DevOps', patterns: [/\bci\/cd\b/gi, /\bgithub actions\b/gi, /\bjenkins\b/gi] },
  { canonical: 'Linux', normalized: 'linux', category: 'Cloud & DevOps', patterns: [/\blinux\b/gi, /\bubuntu\b/gi, /\bbash\b/gi] },
  { canonical: 'Machine Learning', normalized: 'machinelearning', category: 'AI & Data', patterns: [/\bmachine learning\b/gi, /\bscikit-learn\b/gi, /\bsklearn\b/gi] },
  { canonical: 'Deep Learning', normalized: 'deeplearning', category: 'AI & Data', patterns: [/\bdeep learning\b/gi, /\bneural network\b/gi] },
  { canonical: 'PyTorch', normalized: 'pytorch', category: 'AI & Data', patterns: [/\bpytorch\b/gi, /\btorch\b/gi] },
  { canonical: 'TensorFlow', normalized: 'tensorflow', category: 'AI & Data', patterns: [/\btensorflow\b/gi, /\bkeras\b/gi] },
  { canonical: 'Pandas', normalized: 'pandas', category: 'AI & Data', patterns: [/\bpandas\b/gi] },
  { canonical: 'NumPy', normalized: 'numpy', category: 'AI & Data', patterns: [/\bnumpy\b/gi] },
  { canonical: 'Data Structures & Algorithms', normalized: 'dsa', category: 'Core CS', patterns: [/\bdata structures\b/gi, /\balgorithms\b/gi, /\bdsa\b/gi] },
  { canonical: 'Object-Oriented Programming', normalized: 'oop', category: 'Core CS', patterns: [/\boop\b/gi, /\bobject[- ]oriented\b/gi] },
  { canonical: 'Operating Systems', normalized: 'operatingsystems', category: 'Core CS', patterns: [/\boperating systems\b/gi] },
  { canonical: 'Computer Networks', normalized: 'computernetworks', category: 'Core CS', patterns: [/\bcomputer networks\b/gi, /\btcp\/ip\b/gi] },
  { canonical: 'Unit Testing', normalized: 'testing', category: 'Engineering Practices', patterns: [/\bpytest\b/gi, /\bjest\b/gi, /\bjunit\b/gi, /\bunit test\b/gi] },
];

export const SKILL_BY_NORMALIZED = new Map<string, SkillSpec>(
  SKILL_TAXONOMY.map((spec) => [spec.normalized, spec])
);

export function normalizeSkillName(rawName: string): string {
  const lowered = rawName.trim().toLowerCase();
  for (const spec of SKILL_TAXONOMY) {
    if (spec.canonical.toLowerCase() === lowered || spec.normalized === lowered) {
      return spec.normalized;
    }
    for (const pattern of spec.patterns) {
      const re = new RegExp(pattern.source, 'i');
      if (re.test(lowered)) {
        return spec.normalized;
      }
    }
  }
  return lowered.replace(/[^a-z0-9]/g, '');
}

export function findSkillsInText(text: string): Array<{
  skillName: string;
  normalizedName: string;
  category: string;
  mentionCount: number;
}> {
  const found: Array<{
    skillName: string;
    normalizedName: string;
    category: string;
    mentionCount: number;
  }> = [];

  for (const spec of SKILL_TAXONOMY) {
    let totalMatches = 0;
    for (const pattern of spec.patterns) {
      const re = new RegExp(pattern.source, 'gi');
      const matches = text.match(re);
      if (matches) {
        totalMatches += matches.length;
      }
    }
    if (totalMatches > 0) {
      found.push({
        skillName: spec.canonical,
        normalizedName: spec.normalized,
        category: spec.category,
        mentionCount: totalMatches,
      });
    }
  }
  return found;
}
