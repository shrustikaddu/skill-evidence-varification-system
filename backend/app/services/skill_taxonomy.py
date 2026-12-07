import re
from dataclasses import dataclass
from typing import Dict, List, Tuple


@dataclass(frozen=True)
class SkillSpec:
    canonical: str
    normalized: str
    category: str
    patterns: Tuple[str, ...]


SKILL_TAXONOMY: List[SkillSpec] = [
    SkillSpec("Python", "python", "Programming Languages", (r"\bpython\b", r"\bpython3\b", r"\bpy\b")),
    SkillSpec("JavaScript", "javascript", "Programming Languages", (r"\bjavascript\b", r"\becmascript\b", r"\bes6\b", r"\bjs\b")),
    SkillSpec("TypeScript", "typescript", "Programming Languages", (r"\btypescript\b", r"\btsx\b")),
    SkillSpec("Java", "java", "Programming Languages", (r"\bjava\b", r"\bjdk\b", r"\bjvm\b")),
    SkillSpec("C++", "cpp", "Programming Languages", (r"c\+\+", r"\bcpp\b")),
    SkillSpec("C", "c", "Programming Languages", (r"(?<![a-zA-Z0-9+#])c(?![a-zA-Z0-9+#/])", r"\bansi c\b", r"\bgcc\b")),
    SkillSpec("Go", "go", "Programming Languages", (r"\bgolang\b", r"\bgo\s+(?:programming|language|backend|api|mod)\b")),
    SkillSpec("Rust", "rust", "Programming Languages", (r"\brust\b", r"\bcargo\b")),
    SkillSpec("SQL", "sql", "Databases", (r"\bsql\b", r"\bpl/sql\b", r"\btsql\b")),
    SkillSpec("React", "react", "Frontend", (r"\breact\b", r"\breact\.js\b", r"\breactjs\b")),
    SkillSpec("Next.js", "nextjs", "Frontend", (r"\bnext\.js\b", r"\bnextjs\b")),
    SkillSpec("Angular", "angular", "Frontend", (r"\bangular\b", r"\bangularjs\b")),
    SkillSpec("Vue.js", "vuejs", "Frontend", (r"\bvue\.js\b", r"\bvuejs\b", r"\bvue\b")),
    SkillSpec("Tailwind CSS", "tailwindcss", "Frontend", (r"\btailwind\b", r"\btailwindcss\b", r"\btailwind css\b")),
    SkillSpec("HTML/CSS", "htmlcss", "Frontend", (r"\bhtml5?\b", r"\bcss3?\b")),
    SkillSpec("Node.js", "nodejs", "Backend", (r"\bnode\.js\b", r"\bnodejs\b")),
    SkillSpec("Express.js", "expressjs", "Backend", (r"\bexpress\.js\b", r"\bexpressjs\b")),
    SkillSpec("FastAPI", "fastapi", "Backend", (r"\bfastapi\b",)),
    SkillSpec("Django", "django", "Backend", (r"\bdjango\b",)),
    SkillSpec("Flask", "flask", "Backend", (r"\bflask\b",)),
    SkillSpec("Spring Boot", "springboot", "Backend", (r"\bspring\s*boot\b", r"\bspringboot\b")),
    SkillSpec("GraphQL", "graphql", "Backend", (r"\bgraphql\b",)),
    SkillSpec("REST API", "restapi", "Backend", (r"\brest\s*api\b", r"\brestful\b")),
    SkillSpec("PostgreSQL", "postgresql", "Databases", (r"\bpostgresql\b", r"\bpostgres\b", r"\bpsycopg\b")),
    SkillSpec("MySQL", "mysql", "Databases", (r"\bmysql\b",)),
    SkillSpec("MongoDB", "mongodb", "Databases", (r"\bmongodb\b", r"\bmongoose\b")),
    SkillSpec("Redis", "redis", "Databases", (r"\bredis\b",)),
    SkillSpec("Supabase", "supabase", "Databases", (r"\bsupabase\b",)),
    SkillSpec("SQLAlchemy", "sqlalchemy", "Backend", (r"\bsqlalchemy\b", r"\balembic\b")),
    SkillSpec("Docker", "docker", "Cloud & DevOps", (r"\bdocker\b", r"\bdockerfile\b")),
    SkillSpec("Kubernetes", "kubernetes", "Cloud & DevOps", (r"\bkubernetes\b", r"\bk8s\b")),
    SkillSpec("AWS", "aws", "Cloud & DevOps", (r"\baws\b", r"\bamazon web services\b", r"\bec2\b", r"\bs3\b")),
    SkillSpec("Google Cloud", "gcp", "Cloud & DevOps", (r"\bgcp\b", r"\bgoogle cloud\b")),
    SkillSpec("Git", "git", "Cloud & DevOps", (r"\bgit\b", r"\bgithub\b")),
    SkillSpec("CI/CD", "cicd", "Cloud & DevOps", (r"\bci/cd\b", r"\bgithub actions\b", r"\bjenkins\b")),
    SkillSpec("Linux", "linux", "Cloud & DevOps", (r"\blinux\b", r"\bubuntu\b", r"\bbash\b")),
    SkillSpec("Machine Learning", "machinelearning", "AI & Data", (r"\bmachine learning\b", r"\bscikit-learn\b", r"\bsklearn\b")),
    SkillSpec("Deep Learning", "deeplearning", "AI & Data", (r"\bdeep learning\b", r"\bneural network\b")),
    SkillSpec("PyTorch", "pytorch", "AI & Data", (r"\bpytorch\b", r"\btorch\b")),
    SkillSpec("TensorFlow", "tensorflow", "AI & Data", (r"\btensorflow\b", r"\bkeras\b")),
    SkillSpec("Pandas", "pandas", "AI & Data", (r"\bpandas\b",)),
    SkillSpec("NumPy", "numpy", "AI & Data", (r"\bnumpy\b",)),
    SkillSpec("Data Structures & Algorithms", "dsa", "Core CS", (r"\bdata structures\b", r"\balgorithms\b", r"\bdsa\b")),
    SkillSpec("Object-Oriented Programming", "oop", "Core CS", (r"\boop\b", r"\bobject[- ]oriented\b")),
    SkillSpec("Operating Systems", "operatingsystems", "Core CS", (r"\boperating systems\b",)),
    SkillSpec("Computer Networks", "computernetworks", "Core CS", (r"\bcomputer networks\b", r"\btcp/ip\b")),
    SkillSpec("Unit Testing", "testing", "Engineering Practices", (r"\bpytest\b", r"\bjest\b", r"\bjunit\b", r"\bunit test\b")),
]

SKILL_BY_NORMALIZED: Dict[str, SkillSpec] = {s.normalized: s for s in SKILL_TAXONOMY}


def normalize_skill_name(raw_name: str) -> str:
    lowered = raw_name.strip().lower()
    for spec in SKILL_TAXONOMY:
        if spec.canonical.lower() == lowered or spec.normalized == lowered:
            return spec.normalized
        for pattern in spec.patterns:
            if re.search(pattern, lowered, flags=re.IGNORECASE):
                return spec.normalized
    return re.sub(r"[^a-z0-9]", "", lowered)


def find_skills_in_text(text: str) -> List[Dict[str, object]]:
    found: List[Dict[str, object]] = []
    for spec in SKILL_TAXONOMY:
        total_matches = 0
        for pattern in spec.patterns:
            matches = re.findall(pattern, text, flags=re.IGNORECASE)
            total_matches += len(matches)
        if total_matches > 0:
            found.append(
                {
                    "skill_name": spec.canonical,
                    "normalized_name": spec.normalized,
                    "category": spec.category,
                    "mention_count": total_matches,
                }
            )
    return found
