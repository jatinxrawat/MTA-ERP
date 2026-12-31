import { AuthProvider } from "@/shared/context/AuthContext.jsx";
import { ThemeProvider } from "@/shared/context/ThemeContext.jsx";
import { ToastProvider } from "@/shared/context/ToastContext.jsx";
import { Toast } from "@/shared/components/ui/index.jsx";
import ErrorBoundary from "@/shared/components/ErrorBoundary.jsx";
import AppRoutes from "./routes/AppRoutes.jsx";

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <ToastProvider>
            <AppRoutes />
            <Toast />
          </ToastProvider>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
