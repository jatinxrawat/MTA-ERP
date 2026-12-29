export const payrollService = {
  async listPayslips(db) {
    if (!db?.teacherId) return [];
    return (db.payrollRecords || [])
      .filter((p) => p.teacherId === db.teacherId && p.status === "Published")
      .sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  },

  async getPayslip(db, payslipId) {
    const list = await this.listPayslips(db);
    return list.find((p) => p.id === payslipId) || null;
  },

  updateSalary() {
    throw Error("Salary and payroll records are read-only for teachers.");
  },
};
