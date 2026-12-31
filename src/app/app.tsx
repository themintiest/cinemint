import { useEffect } from "react";
import { useTranslation } from "react-i18next";

interface AppProps {
  setWindowTitle: (title: string) => Promise<void>;
}

export function App({ setWindowTitle }: AppProps) {
  const { t } = useTranslation();
  const title = t("window.title", { name: t("screenplay.untitled") });

  useEffect(() => {
    void setWindowTitle(title);
  }, [setWindowTitle, title]);

  return (
    <main className="p-8">
      {/* One blank A4 page, the default paper. */}
      <div className="mx-auto h-[297mm] w-[210mm] bg-card shadow-page" />
    </main>
  );
}
