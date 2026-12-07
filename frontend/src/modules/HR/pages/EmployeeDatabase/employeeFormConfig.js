// Field names the posts API may use for the class
const CLASS_KEYS = ['class', 'post_class', 'postClass', 'class_name', 'className', 'post_class_name', 'class_id', 'classId'];

/** The class of a post row from the posts list ('' when it has none). */
export const postClassOf = (post) => {
  if (!post) return '';
  for (const key of CLASS_KEYS) {
    const v = post[key];
    if (v != null && String(v).trim() !== '') return String(v).trim();
  }
  return '';
};

const isClassOne = (cls) => {
  const v = String(cls ?? '').trim();
  return /^(class|cl\.?|grade)?[\s.-]*(1|i)$/i.test(v)
    || /^group[\s-]*a$/i.test(v)
    || /^(class|cl\.?)[\s.-]*(1|i)\b(?![iv])/i.test(v);
};

/** Medical department: id 006 (leading zeros ignored) or, failing that, its name */
const isMedicalDepartment = (departmentId, departmentName) =>
  String(departmentId ?? '').trim().replace(/^0+/, '') === '6'
  || String(departmentName ?? '').trim().toLowerCase() === 'medical';

export function retirementAgeFor(departmentId, departmentName, postClass) {
  return isMedicalDepartment(departmentId, departmentName) && isClassOne(postClass) ? 62 : 60;
}

/**
 * Last day of the month in which the employee reaches the age;
 * born on the 1st -> last day of the previous month. '' when the DOB is not a valid date.
 */
export function retirementDateFor(dob, age) {
  const m = String(dob || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const year = Number(m[1]) + age;
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const d = new Date(year, day === 1 ? month : month + 1, 0);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const MAX_DEGREES = 10;
export const DEGREE_KEYS = { ugCount: 'ugDisciplines', pgCount: 'pgDisciplines' };

// Column sizes in tbl_employee_master: longer text fails the insert (SQL error 2628)
export const MAX_LENGTH = { employeeName: 50, referenceNumber: 50, empDivisionName: 100, otherParentOrg: 100 };

export const EMPLOYEE_STAGES = [
  { id: 'basic', number: '01', title: 'Basic Details', subtitle: 'Personal & Demographics' },
  { id: 'education', number: '02', title: 'Educational Qualification', subtitle: 'Degrees & Highest Level' },
  { id: 'designation', number: '03', title: 'Designation & Post', subtitle: 'Post, Dept & Joining' },
];
