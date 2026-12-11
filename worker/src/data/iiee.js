/* Official course schemes for the Institute of Industrial Electronics
   Engineering (IIEE), PCSIR Karachi, NED UET affiliated.
   Sources:
   - B.E. Industrial Electronics, Batch 2025 scheme (138 credit hours)
   - B.E. Computer Systems Engineering, Batch 2026 scheme (140 credit hours)
   Keep this file as the single source of truth for the chat picker and prompt. */

const IE_SEMESTERS = {
  1: { label: "Year 1 · Fall", courses: [
    { code: "HS115", title: "Functional English", theory: 2, lab: 0 },
    { code: "MS111", title: "Calculus and Analytical Geometry", theory: 3, lab: 0 },
    { code: "MS115", title: "Applied Physics", theory: 2, lab: 1 },
    { code: "IE114", title: "Engineering Drawing", theory: 0, lab: 1 },
    { code: "IE115", title: "Engineering Materials and Workshop", theory: 1, lab: 1 },
    { code: "IE116", title: "Linear Circuit Analysis", theory: 3, lab: 1 },
    { code: "CS111", title: "Application of ICT", theory: 2, lab: 1 },
    { code: "CY100", title: "Chemistry", theory: 0, lab: 0, note: "non-credit" },
  ] },
  2: { label: "Year 1 · Spring", courses: [
    { code: "HS124", title: "Communication and Presentation Skills", theory: 2, lab: 0 },
    { code: "HS122", title: "Islamic Studies (Muslims) / HS123 Ethical Behaviour (Non-Muslims)", theory: 2, lab: 0 },
    { code: "HS231", title: "Pakistan Studies", theory: 2, lab: 0 },
    { code: "MS121", title: "Differential Equations", theory: 3, lab: 0 },
    { code: "IE121", title: "Basic Electronics", theory: 3, lab: 1 },
    { code: "IE122", title: "Fabrication Workshop", theory: 0, lab: 1 },
    { code: "IE125", title: "Computer Programming", theory: 3, lab: 1 },
  ] },
  3: { label: "Year 2 · Fall", courses: [
    { code: "HS232", title: "Ideology and Constitution of Pakistan", theory: 2, lab: 0 },
    { code: "MS231", title: "Complex Variables and Transforms", theory: 3, lab: 0 },
    { code: "IE232", title: "PCB Designing", theory: 0, lab: 1 },
    { code: "IE235", title: "Electronic Circuit Design", theory: 3, lab: 1 },
    { code: "IE231", title: "Electromagnetic Field Theory", theory: 2, lab: 0 },
    { code: "IE357", title: "Electrical Machines", theory: 3, lab: 1 },
    { code: "HS233", title: "Civics and Community Engagement", theory: 2, lab: 0 },
  ] },
  4: { label: "Year 2 · Spring", courses: [
    { code: "MS241", title: "Linear Algebra", theory: 3, lab: 0 },
    { code: "IE245", title: "Digital Logic Design", theory: 3, lab: 1 },
    { code: "IE246", title: "Instrumentation and Measurements", theory: 3, lab: 1 },
    { code: "IE247", title: "Basic Mechanical Engineering", theory: 2, lab: 0 },
    { code: "IE248", title: "Electrical Network Analysis", theory: 3, lab: 1 },
    { code: "HS241", title: "Occupational Health and Safety", theory: 1, lab: 0 },
    { code: "HS200", title: "Community Service", theory: 0, lab: 0, note: "non-credit" },
  ] },
  5: { label: "Year 3 · Fall", courses: [
    { code: "IE359", title: "Probability and Statistics for Engineers", theory: 2, lab: 0 },
    { code: "IE352", title: "Integrated Circuits", theory: 3, lab: 1 },
    { code: "IE358", title: "Microprocessors and Microcontrollers", theory: 3, lab: 1 },
    { code: "IE356", title: "Signals and Systems", theory: 3, lab: 1 },
    { code: "IE362", title: "Power Electronics", theory: 3, lab: 1 },
  ] },
  6: { label: "Year 3 · Spring", courses: [
    { code: "HS361", title: "Expository Writing", theory: 3, lab: 0 },
    { code: "EL46X", title: "Elective (Non-Engineering)", theory: 2, lab: 0, note: "choose with advisor" },
    { code: "IE361", title: "Feedback Control Systems", theory: 3, lab: 1 },
    { code: "IE364", title: "Embedded Systems", theory: 2, lab: 1 },
    { code: "IE384", title: "Communication Systems", theory: 3, lab: 1 },
    { code: "HSXXX", title: "Foreign Language I", theory: 0, lab: 0, note: "non-credit" },
  ] },
  7: { label: "Year 4 · Fall", courses: [
    { code: "MS484", title: "Entrepreneurship", theory: 2, lab: 0 },
    { code: "IE475", title: "Artificial Intelligence", theory: 3, lab: 1 },
    { code: "EL471", title: "Digital Signal Processing", theory: 3, lab: 1 },
    { code: "IE473", title: "Industrial Process Control", theory: 2, lab: 1 },
    { code: "IE485", title: "Final Year Design Project", theory: 0, lab: 3 },
    { code: "HSXXX", title: "Foreign Language II", theory: 0, lab: 0, note: "non-credit" },
  ] },
  8: { label: "Year 4 · Spring", courses: [
    { code: "MS471", title: "Numerical Methods", theory: 3, lab: 0 },
    { code: "MS483", title: "Engineering Economics and Management", theory: 3, lab: 0 },
    { code: "EL47X", title: "Elective (Engineering)", theory: 3, lab: 1, note: "choose with advisor" },
    { code: "IE483", title: "Industrial Instrumentation Systems", theory: 2, lab: 1 },
    { code: "IE485", title: "Final Year Design Project", theory: 0, lab: 3 },
  ] },
};

const CSE_SEMESTERS = {
  1: { label: "Year 1 · Fall", courses: [
    { code: "HS115", title: "Functional English", theory: 2, lab: 0 },
    { code: "HS232", title: "Ideology and Constitution of Pakistan", theory: 2, lab: 0 },
    { code: "MS111", title: "Calculus and Analytical Geometry", theory: 3, lab: 0 },
    { code: "MS115", title: "Applied Physics", theory: 2, lab: 1 },
    { code: "CS112", title: "Basic Electrical Engineering", theory: 3, lab: 1 },
    { code: "CS113", title: "Computer Programming", theory: 3, lab: 1 },
    { code: "CY100", title: "Chemistry", theory: 0, lab: 0, note: "non-credit" },
  ] },
  2: { label: "Year 1 · Spring", courses: [
    { code: "HS124", title: "Communication and Presentation Skills", theory: 2, lab: 0 },
    { code: "CS111", title: "Applications of ICT", theory: 2, lab: 1 },
    { code: "HS122", title: "Islamic Studies (Muslims) / HS123 Ethical Behaviour (Non-Muslims)", theory: 2, lab: 0 },
    { code: "MS121", title: "Differential Equations", theory: 3, lab: 0 },
    { code: "IE121", title: "Basic Electronics", theory: 3, lab: 1 },
    { code: "CS121", title: "Object Oriented Programming", theory: 3, lab: 1 },
  ] },
  3: { label: "Year 2 · Fall", courses: [
    { code: "MS231", title: "Complex Variables and Transforms", theory: 3, lab: 0 },
    { code: "HS231", title: "Pakistan Studies", theory: 2, lab: 0 },
    { code: "IE245", title: "Digital Logic Design", theory: 3, lab: 1 },
    { code: "CS231", title: "Data Structures and Algorithms", theory: 3, lab: 1 },
    { code: "IE359", title: "Probability and Statistics for Engineers", theory: 3, lab: 0 },
    { code: "HS233", title: "Civics and Community Engagement", theory: 2, lab: 0 },
  ] },
  4: { label: "Year 2 · Spring", courses: [
    { code: "MS241", title: "Linear Algebra", theory: 3, lab: 0 },
    { code: "IE356", title: "Signals and Systems", theory: 3, lab: 1 },
    { code: "CS241", title: "Computer Architecture", theory: 3, lab: 0 },
    { code: "CS242", title: "Operating Systems", theory: 3, lab: 1 },
    { code: "CS243", title: "Database Management Systems", theory: 3, lab: 1 },
    { code: "HS200", title: "Community Service", theory: 0, lab: 0, note: "non-credit" },
    { code: "HS242", title: "Understanding of Holy Quran-I / Introduction to Ethics-I", theory: 1, lab: 0 },
  ] },
  5: { label: "Year 3 · Fall", courses: [
    { code: "CS351", title: "Computer Communication Networks", theory: 3, lab: 1 },
    { code: "IE358", title: "Microprocessors and Microcontrollers", theory: 3, lab: 1 },
    { code: "CS352", title: "Software Engineering", theory: 3, lab: 1 },
    { code: "CS353", title: "Automation and Control", theory: 3, lab: 1 },
    { code: "CS354", title: "Cyber Physical Systems", theory: 2, lab: 1 },
    { code: "HSXXX", title: "Foreign Language I", theory: 0, lab: 0, note: "non-credit" },
    { code: "HS352", title: "Understanding of Holy Quran-II / Introduction to Ethics-II", theory: 1, lab: 0 },
  ] },
  6: { label: "Year 3 · Spring", courses: [
    { code: "HS361", title: "Expository Writing", theory: 3, lab: 0 },
    { code: "HS241", title: "Occupational Health and Safety", theory: 1, lab: 0 },
    { code: "MS471", title: "Numerical Methods", theory: 3, lab: 0 },
    { code: "IE471", title: "Digital Signal Processing", theory: 3, lab: 1 },
    { code: "IE475", title: "Artificial Intelligence", theory: 3, lab: 1 },
    { code: "EL46X", title: "Elective I (Non-Engineering)", theory: 2, lab: 0, note: "choose with advisor" },
  ] },
  7: { label: "Year 4 · Fall", courses: [
    { code: "MS484", title: "Entrepreneurship", theory: 2, lab: 0 },
    { code: "EL47X", title: "Elective II (Engineering)", theory: 2, lab: 1, note: "choose with advisor" },
    { code: "CS471", title: "Industrial IoT and Informatics", theory: 2, lab: 1 },
    { code: "CS472", title: "Real Time Systems", theory: 3, lab: 1 },
    { code: "CS473", title: "Final Year Project", theory: 0, lab: 3 },
  ] },
  8: { label: "Year 4 · Spring", courses: [
    { code: "EL48X", title: "Elective III (Engineering)", theory: 2, lab: 0, note: "choose with advisor" },
    { code: "MS483", title: "Engineering Economics and Management", theory: 3, lab: 0 },
    { code: "CS481", title: "Robotic Systems Designs", theory: 2, lab: 1 },
    { code: "CS482", title: "Industrial Systems Analytics", theory: 3, lab: 1 },
    { code: "CS473", title: "Final Year Project", theory: 0, lab: 3 },
    { code: "HSXXX", title: "Foreign Language II", theory: 0, lab: 0, note: "non-credit" },
  ] },
};

export const IIEE_SCHEME = {
  updated: "2026",
  institute: "Institute of Industrial Electronics Engineering (IIEE), PCSIR Karachi",
  affiliation: "NED University of Engineering and Technology",
  accreditation: "Pakistan Engineering Council — OBE Level II",
  programmes: {
    IE: {
      name: "Industrial Electronics Engineering",
      short: "Industrial Electronics",
      credits: 138,
      semesters: IE_SEMESTERS,
    },
    CSE: {
      name: "Computer Systems Engineering",
      short: "Computer Systems",
      credits: 140,
      semesters: CSE_SEMESTERS,
    },
  },
  electives: {
    nonEngineering: [
      { code: "EL461", title: "Organizational Behavior", theory: 2, lab: 0 },
      { code: "EL462", title: "Critical Thinking", theory: 2, lab: 0 },
      { code: "EL463", title: "Sociology for Engineers", theory: 2, lab: 0 },
    ],
    cseEngineeringII: [
      { code: "EL475", title: "Distributed Computing", theory: 2, lab: 1 },
      { code: "EL476", title: "Deep Learning", theory: 2, lab: 1 },
      { code: "EL477", title: "Computer Vision", theory: 2, lab: 1 },
    ],
    cseEngineeringIII: [
      { code: "EL481", title: "Cyber Security", theory: 2, lab: 0 },
      { code: "EL482", title: "Cloud Computing", theory: 2, lab: 0 },
      { code: "EL483", title: "Block Chain Technology", theory: 2, lab: 0 },
    ],
  },
};

export function findIieeCourse(programme, semester, code) {
  const p = IIEE_SCHEME.programmes[String(programme || "").toUpperCase()];
  if (!p) return null;
  const sem = p.semesters[Number(semester)];
  if (!sem) return null;
  const wanted = String(code || "").toUpperCase();
  return sem.courses.find((c) => c.code === wanted) || null;
}
