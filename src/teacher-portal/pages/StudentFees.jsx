import { useMemo } from "react";
import StudentFeeTracker from "../../shared/components/StudentFeeTracker.jsx";
import { useTeacherPortal } from "../hooks/useTeacherPortal.js";

export default function StudentFees() {
  const { db } = useTeacherPortal();
  const classIds = useMemo(
    () => (db?.classes || []).map((c) => c.id),
    [db?.classes],
  );
  return (
    <StudentFeeTracker
      db={db}
      canEdit={false}
      roleLabel="Teacher"
      restrictClassIds={classIds}
    />
  );
}
