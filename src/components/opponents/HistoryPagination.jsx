import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { t } from "../../i18n/translate.js";
import { Button } from "../ui/Core.jsx";

export const historyPageSize = 5;

export default function HistoryPagination({ page, pageCount, onPageChange }) {
  if (pageCount <= 1) return null;
  return <div className="opponent-history-pagination">
    <Button type="button" variant="ghost" aria-label={t("Page précédente")} disabled={page === 1} onClick={() => onPageChange(page - 1)}>
      <ChevronLeft size={16} aria-hidden="true" />
    </Button>
    <span role="status">{t("Page {0} sur {1}", [page, pageCount])}</span>
    <Button type="button" variant="ghost" aria-label={t("Page suivante")} disabled={page === pageCount} onClick={() => onPageChange(page + 1)}>
      <ChevronRight size={16} aria-hidden="true" />
    </Button>
  </div>;
}
