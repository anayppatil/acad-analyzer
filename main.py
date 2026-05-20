import os
import sqlite3
from fastapi import FastAPI, HTTPException, Query
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse

app = FastAPI()

DB_FILE = os.path.join(os.path.dirname(__file__), "acad_analyzer.db")

def get_db():
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    return conn

# Mount static directory
app.mount("/static", StaticFiles(directory="static"), name="static")

@app.get("/")
def serve_index():
    return FileResponse("static/index.html")

@app.get("/api/meta")
def get_meta():
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT DISTINCT batch_year, branch FROM students ORDER BY batch_year DESC, branch ASC")
    rows = cursor.fetchall()
    conn.close()
    
    meta = {}
    for r in rows:
        y = str(r["batch_year"])
        b = r["branch"]
        if y not in meta:
            meta[y] = []
        meta[y].append(b)
    return meta

def parse_lists(years_str, branches_str):
    years_list = [y.strip() for y in years_str.split(',') if y.strip()]
    branches_list = [b.strip() for b in branches_str.split(',') if b.strip()]
    return years_list, branches_list

def build_in_clause(field_year, field_branch, num_years, num_branches):
    y_placeholders = ','.join(['?'] * num_years)
    b_placeholders = ','.join(['?'] * num_branches)
    return f"{field_year} IN ({y_placeholders}) AND {field_branch} IN ({b_placeholders})"

@app.get("/api/dashboard_stats")
def get_dashboard_stats(years: str = Query(...), branches: str = Query(...)):
    conn = get_db()
    cursor = conn.cursor()
    
    years_list, branches_list = parse_lists(years, branches)
    if not years_list or not branches_list:
        return {"total_valid": 0, "total_invalid": 0, "avg_cgpa": 0, "total_subjects": 0}
        
    where_clause = build_in_clause("students.batch_year", "students.branch", len(years_list), len(branches_list))
    params = tuple(years_list + branches_list)

    # Total Valid (CGPA > 0)
    cursor.execute(f"""
        SELECT COUNT(*), AVG(cgpa) FROM cgpa_details 
        JOIN students ON cgpa_details.register_number = students.register_number
        WHERE {where_clause} AND cgpa_details.cgpa > 0
    """, params)
    valid_row = cursor.fetchone()
    total_valid = valid_row[0] or 0
    avg_cgpa = round(valid_row[1] or 0.0, 2)
    
    # Total Invalid (missing or CGPA == 0)
    cursor.execute(f"""
        SELECT COUNT(*) FROM students 
        LEFT JOIN cgpa_details ON students.register_number = cgpa_details.register_number
        WHERE {where_clause} AND (cgpa_details.cgpa IS NULL OR cgpa_details.cgpa = 0)
    """, params)
    total_invalid = cursor.fetchone()[0] or 0
    
    # Total Subjects
    cursor.execute(f"""
        SELECT COUNT(DISTINCT course_code) FROM subject_grades
        JOIN students ON subject_grades.register_number = students.register_number
        WHERE {where_clause}
    """, params)
    total_subjects = cursor.fetchone()[0] or 0
    
    conn.close()
    return {
        "total_valid": total_valid,
        "total_invalid": total_invalid,
        "avg_cgpa": avg_cgpa,
        "total_subjects": total_subjects
    }

@app.get("/api/ranklist")
def get_ranklist(years: str = Query(...), branches: str = Query(...)):
    conn = get_db()
    cursor = conn.cursor()
    
    years_list, branches_list = parse_lists(years, branches)
    if not years_list or not branches_list:
        return []
        
    where_clause = build_in_clause("s.batch_year", "s.branch", len(years_list), len(branches_list))
    params = tuple(years_list + branches_list)
    
    cursor.execute(f"""
        SELECT s.register_number, s.name, c.cgpa
        FROM students s
        JOIN cgpa_details c ON s.register_number = c.register_number
        WHERE {where_clause} AND c.cgpa > 0
        ORDER BY c.cgpa DESC, s.register_number ASC
    """, params)
    rows = cursor.fetchall()
    conn.close()
    
    ranklist = []
    for i, r in enumerate(rows):
        ranklist.append({
            "rank": i + 1,
            "reg_no": r["register_number"],
            "name": r["name"],
            "cgpa": round(r["cgpa"], 2)
        })
    return ranklist

@app.get("/api/subjects")
def get_subjects(years: str = Query(...), branches: str = Query(...)):
    conn = get_db()
    cursor = conn.cursor()
    
    years_list, branches_list = parse_lists(years, branches)
    if not years_list or not branches_list:
        return {}
        
    where_clause = build_in_clause("s.batch_year", "s.branch", len(years_list), len(branches_list))
    params = tuple(years_list + branches_list)
    
    cursor.execute(f"""
        SELECT 
            sg.course_code,
            sg.course_title,
            COUNT(*) as total,
            SUM(CASE WHEN sg.grade = 'S' THEN 1 ELSE 0 END) as S,
            SUM(CASE WHEN sg.grade = 'A' THEN 1 ELSE 0 END) as A,
            SUM(CASE WHEN sg.grade = 'B' THEN 1 ELSE 0 END) as B,
            SUM(CASE WHEN sg.grade = 'C' THEN 1 ELSE 0 END) as C,
            SUM(CASE WHEN sg.grade = 'D' THEN 1 ELSE 0 END) as D,
            SUM(CASE WHEN sg.grade = 'E' THEN 1 ELSE 0 END) as E,
            SUM(CASE WHEN sg.grade = 'P' THEN 1 ELSE 0 END) as P,
            SUM(CASE WHEN sg.grade = 'F' THEN 1 ELSE 0 END) as F,
            SUM(CASE WHEN sg.grade = 'N1' THEN 1 ELSE 0 END) as N1,
            SUM(CASE WHEN sg.grade = 'N2' THEN 1 ELSE 0 END) as N2,
            SUM(CASE WHEN sg.grade = 'N3' THEN 1 ELSE 0 END) as N3,
            SUM(CASE WHEN sg.grade = 'N4' THEN 1 ELSE 0 END) as N4,
            SUM(CASE WHEN sg.grade = 'N' THEN 1 ELSE 0 END) as N
        FROM subject_grades sg
        JOIN students s ON sg.register_number = s.register_number
        WHERE {where_clause}
        GROUP BY sg.course_code, sg.course_title
    """, params)
    rows = cursor.fetchall()
    conn.close()
    
    subjects = {}
    for r in rows:
        subjects[r["course_code"]] = {
            "Title": r["course_title"],
            "Total": r["total"],
            "S": r["S"],
            "A": r["A"],
            "B": r["B"],
            "C": r["C"],
            "D": r["D"],
            "E": r["E"],
            "P": r["P"],
            "F": r["F"],
            "N1": r["N1"],
            "N2": r["N2"],
            "N3": r["N3"],
            "N4": r["N4"],
            "N": r["N"]
        }
    return subjects

@app.get("/api/invalid")
def get_invalid(years: str = Query(...), branches: str = Query(...)):
    conn = get_db()
    cursor = conn.cursor()
    
    years_list, branches_list = parse_lists(years, branches)
    if not years_list or not branches_list:
        return []
        
    where_clause = build_in_clause("s.batch_year", "s.branch", len(years_list), len(branches_list))
    params = tuple(years_list + branches_list)
    
    cursor.execute(f"""
        SELECT s.register_number, s.name, c.cgpa
        FROM students s
        LEFT JOIN cgpa_details c ON s.register_number = c.register_number
        WHERE {where_clause} AND (c.cgpa IS NULL OR c.cgpa = 0)
    """, params)
    rows = cursor.fetchall()
    conn.close()
    
    invalid = []
    for r in rows:
        invalid.append({
            "reg_no": r["register_number"],
            "name": r["name"],
            "reason": "Missing details" if r["cgpa"] is None else "0.00 CGPA"
        })
    return invalid

@app.get("/api/student/{reg_no}")
def get_student(reg_no: str, years: str = Query(...), branches: str = Query(...)):
    conn = get_db()
    cursor = conn.cursor()
    
    cursor.execute("SELECT * FROM students WHERE register_number = ?", (reg_no,))
    student = cursor.fetchone()
    if not student:
        conn.close()
        raise HTTPException(status_code=404, detail="Student not found")
        
    cursor.execute("SELECT * FROM cgpa_details WHERE register_number = ?", (reg_no,))
    cgpa = cursor.fetchone()
    
    cursor.execute("SELECT * FROM subject_grades WHERE register_number = ?", (reg_no,))
    courses = cursor.fetchall()
    
    years_list, branches_list = parse_lists(years, branches)
    where_clause = build_in_clause("s.batch_year", "s.branch", len(years_list), len(branches_list))
    params = tuple(years_list + branches_list)
    
    # Calculate rank dynamically within the year/branch
    cursor.execute(f"""
        SELECT s.register_number
        FROM students s
        JOIN cgpa_details c ON s.register_number = c.register_number
        WHERE {where_clause} AND c.cgpa > 0
        ORDER BY c.cgpa DESC, s.register_number ASC
    """, params)
    rank_rows = cursor.fetchall()
    
    rank = 0
    for i, r in enumerate(rank_rows):
        if r["register_number"] == reg_no:
            rank = i + 1
            break
            
    conn.close()
    
    return {
        "reg_no": reg_no,
        "name": student["name"],
        "rank": rank,
        "cgpa": round(cgpa["cgpa"], 2) if cgpa else 0.0,
        "cgpa_details": {
            "CreditsRegistered": cgpa["credits_registered"] if cgpa else 0.0,
            "CreditsEarned": cgpa["credits_earned"] if cgpa else 0.0,
            "SGrades": cgpa["s_grades"] if cgpa else 0,
            "AGrades": cgpa["a_grades"] if cgpa else 0,
            "BGrades": cgpa["b_grades"] if cgpa else 0,
            "CGrades": cgpa["c_grades"] if cgpa else 0,
            "DGrades": cgpa["d_grades"] if cgpa else 0,
            "EGrades": cgpa["e_grades"] if cgpa else 0,
            "FGrades": cgpa["f_grades"] if cgpa else 0,
            "NGrades": cgpa["n_grades"] if cgpa else 0
        },
        "courses": [
            {
                "CourseCode": c["course_code"],
                "CourseTitle": c["course_title"],
                "Credits": c["credits"],
                "Grade": c["grade"]
            } for c in courses
        ]
    }

@app.get("/api/subject_detail/{course_code}")
def get_subject_detail(course_code: str, years: str = Query(...), branches: str = Query(...)):
    conn = get_db()
    cursor = conn.cursor()
    
    years_list, branches_list = parse_lists(years, branches)
    if not years_list or not branches_list:
        return {"course_code": course_code, "course_title": "Unknown", "breakdown": {}}
        
    where_clause = build_in_clause("s.batch_year", "s.branch", len(years_list), len(branches_list))
    params = tuple([course_code] + years_list + branches_list)
    
    cursor.execute(f"""
        SELECT sg.grade, s.register_number, s.name
        FROM subject_grades sg
        JOIN students s ON sg.register_number = s.register_number
        WHERE sg.course_code = ? AND {where_clause}
        ORDER BY sg.grade ASC, s.register_number ASC
    """, params)
    rows = cursor.fetchall()
    
    cursor.execute("""
        SELECT course_title FROM subject_grades
        WHERE course_code = ?
        LIMIT 1
    """, (course_code,))
    title_row = cursor.fetchone()
    title = title_row["course_title"] if title_row else "Unknown"
    
    conn.close()
    
    grades_breakdown = {}
    for r in rows:
        g = r["grade"]
        if g not in grades_breakdown:
            grades_breakdown[g] = []
        grades_breakdown[g].append({
            "reg_no": r["register_number"],
            "name": r["name"]
        })
        
    return {
        "course_code": course_code,
        "course_title": title,
        "breakdown": grades_breakdown
    }
