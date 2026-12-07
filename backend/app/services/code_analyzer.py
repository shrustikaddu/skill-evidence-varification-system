import ast
import re
from typing import Any, Dict, List, Optional


EXTENSION_LANGUAGE_MAP = {
    ".py": "Python",
    ".ts": "TypeScript",
    ".tsx": "TypeScript",
    ".js": "JavaScript",
    ".jsx": "JavaScript",
    ".java": "Java",
    ".cpp": "C++",
    ".cc": "C++",
    ".c": "C",
    ".go": "Go",
    ".rs": "Rust",
    ".sql": "SQL",
}

IMPORT_SKILL_MAP = {
    "fastapi": "FastAPI",
    "django": "Django",
    "flask": "Flask",
    "sqlalchemy": "SQLAlchemy",
    "psycopg": "PostgreSQL",
    "pg": "PostgreSQL",
    "react": "React",
    "next": "Next.js",
    "express": "Express.js",
    "torch": "PyTorch",
    "tensorflow": "TensorFlow",
    "sklearn": "Machine Learning",
    "pandas": "Pandas",
    "numpy": "NumPy",
    "pytest": "Unit Testing",
    "jest": "Unit Testing",
    "vitest": "Unit Testing",
}


def detect_language(file_name: str, explicit_language: Optional[str]) -> str:
    if explicit_language and explicit_language.strip():
        return explicit_language.strip()
    lower = file_name.lower()
    for ext, lang in EXTENSION_LANGUAGE_MAP.items():
        if lower.endswith(ext):
            return lang
    return "Python"


def analyze_source_code(file_name: str, source_code: str, explicit_language: Optional[str] = None) -> Dict[str, Any]:
    language = detect_language(file_name, explicit_language)
    lines = source_code.splitlines()
    non_empty_lines = [line for line in lines if line.strip()]
    loc = len(non_empty_lines)

    function_count = 0
    class_count = 0
    imports: List[str] = []
    has_error_handling = False
    has_type_annotations = False
    has_docstrings_or_comments = False
    has_async = False
    detected_skills = [language]

    if language == "Python":
        try:
            tree = ast.parse(source_code)
            for node in ast.walk(tree):
                if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    function_count += 1
                    if isinstance(node, ast.AsyncFunctionDef):
                        has_async = True
                    if node.returns is not None or any(arg.annotation is not None for arg in node.args.args):
                        has_type_annotations = True
                    if ast.get_docstring(node):
                        has_docstrings_or_comments = True
                elif isinstance(node, ast.ClassDef):
                    class_count += 1
                elif isinstance(node, ast.Import):
                    for alias in node.names:
                        imports.append(alias.name.split(".")[0])
                elif isinstance(node, ast.ImportFrom) and node.module:
                    imports.append(node.module.split(".")[0])
                elif isinstance(node, ast.Try):
                    has_error_handling = True
        except SyntaxError:
            # Fallback to regex inspection when snippet is partial
            function_count = len(re.findall(r"^\s*(?:async\s+)?def\s+\w+", source_code, flags=re.MULTILINE))
            class_count = len(re.findall(r"^\s*class\s+\w+", source_code, flags=re.MULTILINE))
            imports = re.findall(r"^\s*(?:import|from)\s+([a-zA-Z0-9_]+)", source_code, flags=re.MULTILINE)
            has_error_handling = "try:" in source_code and "except" in source_code
    else:
        function_count = len(
            re.findall(r"(?:\bfunction\s+\w+|\b(?:const|let)\s+\w+\s*=\s*(?:async\s*)?\([^)]*\)\s*=>|\b(?:public|private|protected)?\s*(?:static\s+)?[\w<>\[\]]+\s+\w+\s*\([^)]*\)\s*\{)", source_code)
        )
        class_count = len(re.findall(r"\bclass\s+\w+", source_code))
        imports = re.findall(r"(?:import\s+.*?\s+from\s+['\"]([^'\"]+)['\"]|require\(['\"]([^'\"]+)['\"]\))", source_code)
        imports = [next((p for p in pair if p), "") for pair in imports]
        has_error_handling = bool(re.search(r"\btry\s*\{|\bcatch\s*\(", source_code))
        has_type_annotations = language in ("TypeScript", "Java", "C++", "C", "Go", "Rust")
        has_docstrings_or_comments = bool(re.search(r"//|/\*|\*", source_code))
        has_async = bool(re.search(r"\basync\b|\bawait\b", source_code))

    if any(line.strip().startswith("#") or line.strip().startswith("//") for line in lines):
        has_docstrings_or_comments = True

    unique_imports = sorted({imp.strip() for imp in imports if imp and imp.strip()})
    for imp in unique_imports:
        imp_root = imp.lower().split("/")[0]
        if imp_root in IMPORT_SKILL_MAP:
            skill = IMPORT_SKILL_MAP[imp_root]
            if skill not in detected_skills:
                detected_skills.append(skill)

    if class_count > 0 and "Object-Oriented Programming" not in detected_skills:
        detected_skills.append("Object-Oriented Programming")
    if re.search(r"\bSELECT\b.*\bFROM\b|\bCREATE\s+TABLE\b", source_code, flags=re.IGNORECASE) and "SQL" not in detected_skills:
        detected_skills.append("SQL")

    score = 25.0
    score += min(25.0, loc * 0.45)
    score += min(15.0, function_count * 4.0)
    score += min(10.0, class_count * 5.0)
    if has_error_handling:
        score += 10.0
    if has_type_annotations:
        score += 7.5
    if has_docstrings_or_comments:
        score += 7.5
    if has_async:
        score += 5.0
    code_score = min(100.0, round(score, 1))

    return {
        "file_name": file_name,
        "language": language,
        "lines_of_code": loc,
        "function_count": function_count,
        "class_count": class_count,
        "import_statements": unique_imports,
        "detected_skills": detected_skills,
        "quality_metrics": {
            "has_error_handling": has_error_handling,
            "has_type_annotations": has_type_annotations,
            "has_documentation": has_docstrings_or_comments,
            "uses_async": has_async,
        },
        "code_score": code_score,
    }
