document.addEventListener('DOMContentLoaded', () => {
    // Navigation Logic
    const navLinks = document.querySelectorAll('.nav-links li');
    const tabs = document.querySelectorAll('.tab-content');

    navLinks.forEach(link => {
        link.addEventListener('click', () => {
            navLinks.forEach(l => l.classList.remove('active'));
            tabs.forEach(t => t.classList.remove('active'));

            link.classList.add('active');
            const target = link.getAttribute('data-tab');
            document.getElementById(target).classList.add('active');
        });
    });

    // Global Data State
    let ranklistData = [];
    let subjectsData = {};
    let metaData = {};
    let currentYear = '';
    let currentBranch = '';
    let currentSort = { column: 'Total', dir: 'desc' };

    document.querySelectorAll('th.sortable').forEach(th => {
        th.addEventListener('click', () => {
            const col = th.getAttribute('data-sort');
            if (currentSort.column === col) {
                currentSort.dir = currentSort.dir === 'asc' ? 'desc' : 'asc';
            } else {
                currentSort.column = col;
                currentSort.dir = 'desc';
            }
            // Trigger render with current data
            const q = document.getElementById('search-subjects').value.toLowerCase();
            if (q) {
                const filteredData = {};
                Object.keys(subjectsData).forEach(key => {
                    if (key.toLowerCase().includes(q) || subjectsData[key].Title.toLowerCase().includes(q)) {
                        filteredData[key] = subjectsData[key];
                    }
                });
                renderSubjectsList(filteredData);
            } else {
                renderSubjectsList(subjectsData);
            }
        });
    });

    const yearPills = document.getElementById('year-pills');
    const branchPills = document.getElementById('branch-pills');

    function getSelectedOptions(container) {
        return Array.from(container.querySelectorAll('.pill.active')).map(pill => pill.dataset.value).join(',');
    }

    // Fetch Meta Data for Dropdowns
    fetch('/api/meta')
        .then(res => res.json())
        .then(data => {
            metaData = data;
            
            // Populate years
            const years = Object.keys(data).sort((a, b) => b - a);
            yearPills.innerHTML = years.map((y, idx) => `<div class="pill ${idx === 0 ? 'active' : ''}" data-value="${y}">20${y}</div>`).join('');
            
            // Populate all possible branches
            let allBranches = new Set();
            years.forEach(y => {
                data[y].forEach(b => allBranches.add(b));
            });
            branchPills.innerHTML = Array.from(allBranches).sort().map((b, idx) => `<div class="pill ${idx === 0 ? 'active' : ''}" data-value="${b}">${b}</div>`).join('');
            
            // Add click listeners to pills
            document.querySelectorAll('.pill').forEach(pill => {
                pill.addEventListener('click', function() {
                    this.classList.toggle('active');
                });
            });
            
            fetchData(); // Initial load
        });

    document.getElementById('select-all-years').addEventListener('click', () => {
        const pills = yearPills.querySelectorAll('.pill');
        const allActive = Array.from(pills).every(p => p.classList.contains('active'));
        pills.forEach(p => allActive ? p.classList.remove('active') : p.classList.add('active'));
    });

    document.getElementById('select-all-branches').addEventListener('click', () => {
        const pills = branchPills.querySelectorAll('.pill');
        const allActive = Array.from(pills).every(p => p.classList.contains('active'));
        pills.forEach(p => allActive ? p.classList.remove('active') : p.classList.add('active'));
    });

    document.getElementById('apply-filters-btn').addEventListener('click', fetchData);

    function fetchData() {
        const years = getSelectedOptions(yearPills);
        const branches = getSelectedOptions(branchPills);

        if (!years || !branches) return;
        
        const filterDetails = document.getElementById('filter-details');
        if (filterDetails) filterDetails.removeAttribute('open');

        const qs = `?years=${years}&branches=${branches}`;
        
        const selectionDiv = document.getElementById('current-selection');
        if (selectionDiv) {
            selectionDiv.innerHTML = `
                <div style="margin-bottom: 0.5rem;"><span style="color: var(--text-main);">Years:</span> ${years.split(',').map(y => '20'+y).join(', ')}</div>
                <div><span style="color: var(--text-main);">Branches:</span> ${branches.split(',').join(', ')}</div>
            `;
        }

        // Fetch Dashboard Stats
        fetch('/api/dashboard_stats' + qs)
            .then(res => {
                if(!res.ok) throw new Error("Data not found");
                return res.json();
            })
            .then(data => {
                document.getElementById('stat-valid').textContent = data.total_valid;
                document.getElementById('stat-invalid').textContent = data.total_invalid;
                document.getElementById('stat-avg').textContent = data.avg_cgpa;
                document.getElementById('stat-subjects').textContent = data.total_subjects;
            })
            .catch(() => {
                document.getElementById('stat-valid').textContent = '0';
                document.getElementById('stat-invalid').textContent = '0';
                document.getElementById('stat-avg').textContent = '0';
                document.getElementById('stat-subjects').textContent = '0';
            });

        // Fetch and Render Rank List
        fetch('/api/ranklist' + qs)
            .then(res => res.ok ? res.json() : [])
            .then(data => {
                ranklistData = data;
                renderRankList(data);
            });

        // Fetch and Render Subjects
        fetch('/api/subjects' + qs)
            .then(res => res.ok ? res.json() : {})
            .then(data => {
                subjectsData = data;
                renderSubjectsList(data);
            });

        // Fetch and Render Invalid
        fetch('/api/invalid' + qs)
            .then(res => res.ok ? res.json() : [])
            .then(data => {
                const tbody = document.querySelector('#invalid-table tbody');
                let html = '';
                data.forEach(item => {
                    html += `
                        <tr>
                            <td>${item.reg_no}</td>
                            <td>${item.name || 'N/A'}</td>
                            <td><span style="color: var(--danger)">${item.reason}</span></td>
                        </tr>
                    `;
                });
                tbody.innerHTML = html;
            });
    }

    // Render Rank List Function
    function renderRankList(data) {
        const tbody = document.querySelector('#ranklist-table tbody');
        let html = '';
        data.forEach(student => {
            html += `
                <tr>
                    <td>#${student.rank}</td>
                    <td><strong>${student.reg_no}</strong></td>
                    <td>${student.name}</td>
                    <td><span style="color: var(--accent); font-weight: 800; font-size: 1.1rem;">${student.cgpa}</span></td>
                    <td><button class="btn" onclick="viewStudent('${student.reg_no}')">View Detail</button></td>
                </tr>
            `;
        });
        tbody.innerHTML = html;
    }

    // Render Subjects Function
    function renderSubjectsList(data) {
        const tbody = document.querySelector('#subjects-table tbody');
        tbody.innerHTML = '';
        
        // Convert object to array for sorting
        const subjectsArray = Object.keys(data).map(key => {
            const s = data[key];
            const P_total = (s.S || 0) + (s.A || 0) + (s.B || 0) + (s.C || 0) + (s.D || 0) + (s.E || 0) + (s.P || 0);
            const F_total = (s.N1 || 0) + (s.N2 || 0) + (s.N3 || 0) + (s.N4 || 0) + (s.F || 0) + (s.N || 0);
            let PassRate = 0;
            if (s.Total > 0) {
                PassRate = ((s.Total - F_total) / s.Total * 100);
            }
            return {
                code: key,
                ...s,
                P_total,
                F_total,
                PassRate
            };
        });
        
        subjectsArray.sort((a, b) => {
            let valA = a[currentSort.column];
            let valB = b[currentSort.column];
            
            if (valA === undefined) valA = 0;
            if (valB === undefined) valB = 0;
            
            if (typeof valA === 'string') valA = valA.toLowerCase();
            if (typeof valB === 'string') valB = valB.toLowerCase();
            
            if (valA < valB) return currentSort.dir === 'asc' ? -1 : 1;
            if (valA > valB) return currentSort.dir === 'asc' ? 1 : -1;
            return 0;
        });

        let html = '';
        subjectsArray.forEach(subject => {
            const passRateColor = subject.PassRate < 50 ? 'var(--danger)' : (subject.PassRate > 90 ? 'var(--success)' : 'var(--text-main)');
            
            html += `
                <tr>
                    <td><a href="#" onclick="viewSubject('${subject.code}'); return false;" style="color: var(--accent); font-weight: 800; text-decoration: none;">${subject.code}</a></td>
                    <td>${subject.Title}</td>
                    <td>${subject.Total}</td>
                    <td>${subject.S || 0}</td>
                    <td>${subject.A || 0}</td>
                    <td>${subject.B || 0}</td>
                    <td>${subject.C || 0}</td>
                    <td>${subject.D || 0}</td>
                    <td>${subject.E || 0}</td>
                    <td style="color: var(--success); font-weight: 800;">${subject.P_total}</td>
                    <td style="color: var(--danger); font-weight: 800;">${subject.N1 || 0}</td>
                    <td style="color: var(--danger); font-weight: 800;">${subject.N2 || 0}</td>
                    <td style="color: var(--danger); font-weight: 800;">${subject.N3 || 0}</td>
                    <td style="color: var(--danger); font-weight: 800;">${subject.N4 || 0}</td>
                    <td style="color: var(--danger); font-weight: 800;">${subject.F_total}</td>
                    <td style="color: ${passRateColor}; font-weight: 800;">${subject.PassRate.toFixed(1)}%</td>
                </tr>
            `;
        });
        tbody.innerHTML = html;
    }

    // Search Logic for Rank List
    document.getElementById('search-ranklist').addEventListener('input', (e) => {
        const q = e.target.value.toLowerCase();
        const filtered = ranklistData.filter(s => 
            s.reg_no.toLowerCase().includes(q) || s.name.toLowerCase().includes(q)
        );
        renderRankList(filtered);
    });

    // Search Logic for Subjects
    document.getElementById('search-subjects').addEventListener('input', (e) => {
        const q = e.target.value.toLowerCase();
        const filteredData = {};
        Object.keys(subjectsData).forEach(key => {
            if (key.toLowerCase().includes(q) || subjectsData[key].Title.toLowerCase().includes(q)) {
                filteredData[key] = subjectsData[key];
            }
        });
        renderSubjectsList(filteredData);
    });

    // Modal Logic
    const studentModal = document.getElementById('student-modal');
    const subjectModal = document.getElementById('subject-modal');
    
    document.getElementById('student-modal-close').addEventListener('click', () => {
        studentModal.classList.remove('show');
    });
    
    document.getElementById('subject-modal-close').addEventListener('click', () => {
        subjectModal.classList.remove('show');
    });

    window.onclick = function(event) {
        if (event.target == studentModal) {
            studentModal.classList.remove('show');
        }
        if (event.target == subjectModal) {
            subjectModal.classList.remove('show');
        }
    }
});

// View Student Detail global function
window.viewStudent = function(reg_no) {
    const yearPills = document.getElementById('year-pills');
    const branchPills = document.getElementById('branch-pills');
    const years = Array.from(yearPills.querySelectorAll('.pill.active')).map(p => p.dataset.value).join(',');
    const branches = Array.from(branchPills.querySelectorAll('.pill.active')).map(p => p.dataset.value).join(',');
    const qs = `?years=${years}&branches=${branches}`;

    fetch(`/api/student/${reg_no}${qs}`)
        .then(res => res.json())
        .then(student => {
            const modalBody = document.getElementById('modal-body');
            
            // Build courses table
            let coursesHtml = `
                <table style="margin-top: 1.5rem;">
                    <thead>
                        <tr>
                            <th>Code</th>
                            <th>Title</th>
                            <th>Credits</th>
                            <th>Grade</th>
                        </tr>
                    </thead>
                    <tbody>
            `;
            
            student.courses.forEach(c => {
                let gradeClass = 'grade-other';
                if (c.Grade === 'S') gradeClass = 'grade-s';
                else if (c.Grade === 'A') gradeClass = 'grade-a';
                else if (c.Grade && c.Grade.startsWith('N')) gradeClass = 'grade-n';
                
                coursesHtml += `
                    <tr>
                        <td>${c.CourseCode}</td>
                        <td>${c.CourseTitle}</td>
                        <td>${c.Credits}</td>
                        <td><span class="grade-badge ${gradeClass}">${c.Grade}</span></td>
                    </tr>
                `;
            });
            
            coursesHtml += `</tbody></table>`;

            modalBody.innerHTML = `
                <h2 style="font-size: 2rem; margin-bottom: 0.5rem; color: var(--accent);">${student.name}</h2>
                <p style="color: var(--text-muted); font-size: 1.1rem; margin-bottom: 1rem;">${student.reg_no} | Rank: #${student.rank} | CGPA: <strong style="color: var(--text-main)">${student.cgpa}</strong></p>
                <div style="display: flex; gap: 1rem; margin-bottom: 2rem; flex-wrap: wrap;">
                    <span class="glass" style="padding: 0.5rem 1rem;">Creds Registered: <strong>${student.cgpa_details.CreditsRegistered || 0}</strong></span>
                    <span class="glass" style="padding: 0.5rem 1rem;">Creds Earned: <strong>${student.cgpa_details.CreditsEarned || 0}</strong></span>
                    <span class="glass" style="padding: 0.5rem 1rem;">S: <strong>${student.cgpa_details.SGrades || 0}</strong></span>
                    <span class="glass" style="padding: 0.5rem 1rem;">A: <strong>${student.cgpa_details.AGrades || 0}</strong></span>
                    <span class="glass" style="padding: 0.5rem 1rem;">B: <strong>${student.cgpa_details.BGrades || 0}</strong></span>
                    <span class="glass" style="padding: 0.5rem 1rem;">C: <strong>${student.cgpa_details.CGrades || 0}</strong></span>
                    <span class="glass" style="padding: 0.5rem 1rem;">D: <strong>${student.cgpa_details.DGrades || 0}</strong></span>
                    <span class="glass" style="padding: 0.5rem 1rem;">E: <strong>${student.cgpa_details.EGrades || 0}</strong></span>
                    <span class="glass" style="padding: 0.5rem 1rem;">F: <strong style="color: var(--danger)">${student.cgpa_details.FGrades || 0}</strong></span>
                    <span class="glass" style="padding: 0.5rem 1rem;">N: <strong style="color: var(--danger)">${student.cgpa_details.NGrades || 0}</strong></span>
                </div>
                <h3>Course Details</h3>
                ${coursesHtml}
            `;
            
            document.getElementById('student-modal').classList.add('show');
        });
};

// View Subject Detail global function
window.viewSubject = function(course_code) {
    const yearPills = document.getElementById('year-pills');
    const branchPills = document.getElementById('branch-pills');
    const years = Array.from(yearPills.querySelectorAll('.pill.active')).map(p => p.dataset.value).join(',');
    const branches = Array.from(branchPills.querySelectorAll('.pill.active')).map(p => p.dataset.value).join(',');
    const qs = `?years=${years}&branches=${branches}`;

    fetch(`/api/subject_detail/${course_code}${qs}`)
        .then(res => res.json())
        .then(data => {
            const modalBody = document.getElementById('subject-modal-body');
            
            let html = `
                <h2 style="font-size: 2rem; margin-bottom: 0.5rem; color: var(--accent);">${data.course_code}</h2>
                <p style="color: var(--text-muted); font-size: 1.1rem; margin-bottom: 2rem;">${data.course_title}</p>
            `;
            
            // Sort grades to have logical order: S, A, B, C, D, E, P, N1-N4, F, N
            const gradeOrder = ["S", "A", "B", "C", "D", "E", "P", "F", "N1", "N2", "N3", "N4", "N"];
            const availableGrades = Object.keys(data.breakdown).sort((a, b) => {
                let idxA = gradeOrder.indexOf(a);
                let idxB = gradeOrder.indexOf(b);
                if (idxA === -1) idxA = 99;
                if (idxB === -1) idxB = 99;
                return idxA - idxB;
            });
            
            availableGrades.forEach(grade => {
                const students = data.breakdown[grade];
                
                let gradeClass = 'grade-other';
                if (grade === 'S') gradeClass = 'grade-s';
                else if (grade === 'A') gradeClass = 'grade-a';
                else if (grade && grade.startsWith('N') || grade === 'F') gradeClass = 'grade-n';
                
                let studentsHtml = '';
                students.forEach(s => {
                    studentsHtml += `
                        <li>
                            <span style="font-weight: 600; color: var(--text-main);">${s.reg_no}</span>
                            <span>${s.name}</span>
                        </li>
                    `;
                });
                
                html += `
                    <details>
                        <summary>
                            <span>Grade <span class="grade-badge ${gradeClass}" style="font-size: 0.9rem; padding: 0.1rem 0.5rem;">${grade}</span></span>
                            <span style="color: var(--text-muted); font-size: 0.9rem;">${students.length} Student${students.length !== 1 ? 's' : ''}</span>
                        </summary>
                        <ul>
                            ${studentsHtml}
                        </ul>
                    </details>
                `;
            });
            
            modalBody.innerHTML = html;
            document.getElementById('subject-modal').classList.add('show');
        });
};
