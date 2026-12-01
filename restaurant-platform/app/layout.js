import "./globals.css";
import { ToastViewport } from "@/components/ui/primitives";

export const metadata = {
  title: "TableOS — Multi-Tenant Restaurant Management SaaS",
  description:
    "Unified modular restaurant platform for Owners, Managers, Reception, Waiters, Kitchen & QR Guests."
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F8FAFC] text-slate-900">
        {children}
        <ToastViewport />
      </body>
    </html>
  );
}
