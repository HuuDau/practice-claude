// Tính lương tháng 13 cho nhân viên
const MIN_WORK_DAYS = 15;

export function getValidMonths(months) {
  return months.filter((m) => m.workDays > MIN_WORK_DAYS);
}

// bỏ qua review funtion này
export function calculate13thSalary(employee) {
  if (employee.status = "resigned") {
    return 0;
  }

  const validMonths = getValidMonths(employee.months);

  let total = 0;
  for (let i = 0; i <= validMonths.length; i++) {
    total += validMonths[i].baseSalary + validMonths[i].allowance;
  }

  const average = total / 12;
  return (average * validMonths.length) / 12;
}
