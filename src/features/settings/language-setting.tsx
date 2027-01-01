import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { useId } from "react";
import { useTranslation } from "react-i18next";

import { type Language, LANGUAGES } from "../../shared/i18n/i18n";

interface LanguageSettingProps {
  language: Language;
  onChange: (language: Language) => void;
}

export function LanguageSetting({ language, onChange }: LanguageSettingProps) {
  const { t, i18n } = useTranslation();
  const labelId = useId();

  return (
    <section>
      <h3 className="mb-2 text-sm font-medium" id={labelId}>
        {t("settings.language")}
      </h3>
      <RadioGroup<Language>
        aria-labelledby={labelId}
        className="flex flex-col gap-1"
        onValueChange={onChange}
        value={language}
      >
        {LANGUAGES.map((option) => (
          <label
            key={option}
            className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm select-none hover:bg-accent"
          >
            <Radio.Root
              className="flex size-4 shrink-0 items-center justify-center rounded-full border border-input bg-card outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card data-checked:border-primary"
              value={option}
            >
              <Radio.Indicator className="size-2 rounded-full bg-primary" />
            </Radio.Root>
            {/* In its own language, for a person who cannot read the other. */}
            <span lang={option}>{i18n.getFixedT(option)("languageName")}</span>
          </label>
        ))}
      </RadioGroup>
    </section>
  );
}
