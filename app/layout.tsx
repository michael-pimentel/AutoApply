import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
    title: "AutoApply - Automated Internship Applications",
    description: "Efficiently apply to Software Engineering internships with AI-powered resume tailoring and automated applications",
};

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <html lang="en">
            <body className="antialiased">
                {children}
            </body>
        </html>
    );
}
