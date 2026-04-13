"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { useTranslations } from "next-intl";
import { createRoomType } from "@/modules/host/actions/create-room-type";
import type { CreateRoomTypeResult } from "@/modules/host/types";

// ──────────────────────────────────────────────
// SubmitButton — แยก component เพราะ useFormStatus
// ใช้ได้เฉพาะใน child ของ <form> เท่านั้น
// ──────────────────────────────────────────────
function SubmitButton() {
  const { pending } = useFormStatus();
  const t = useTranslations("roomType");

  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full rounded-lg bg-blue-600 px-4 py-3 text-sm font-medium text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
    >
      {pending ? t("buttons.submitting") : t("buttons.submit")}
    </button>
  );
}

// ──────────────────────────────────────────────
// FieldError — แสดง error ใต้ input แต่ละ field
// ──────────────────────────────────────────────
function FieldError({
  fieldErrors,
  name,
}: {
  fieldErrors: Record<string, string> | undefined;
  name: string;
}) {
  const t = useTranslations("roomType");
  if (!fieldErrors?.[name]) return null;

  return (
    <p className="mt-1 text-sm text-red-600" role="alert">
      {t(`validation.${fieldErrors[name]}`)}
    </p>
  );
}

// ──────────────────────────────────────────────
// Input helpers
// ──────────────────────────────────────────────
function inputClass(hasError: boolean) {
  return `block w-full rounded-lg border px-3 py-2 text-sm shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-1 ${
    hasError
      ? "border-red-400 focus:border-red-500 focus:ring-red-500"
      : "border-gray-300 focus:border-blue-500"
  }`;
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-base font-semibold text-gray-900 mb-4 pb-2 border-b border-gray-200">
      {children}
    </h2>
  );
}

// ──────────────────────────────────────────────
// RoomTypeForm — main component
// ──────────────────────────────────────────────
export default function RoomTypeForm({ propertyId }: { propertyId: string }) {
  const t = useTranslations("roomType");
  const [state, action] = useActionState<CreateRoomTypeResult | null, FormData>(
    createRoomType,
    null
  );

  const fieldErrors = state?.success === false ? state.fieldErrors : undefined;

  return (
    <form action={action} className="space-y-8 max-w-2xl">
      {/* Hidden: propertyId จาก URL param — ส่งผ่าน hidden input ไม่ให้ user แก้ */}
      <input type="hidden" name="propertyId" value={propertyId} />

      {/* ─── Section: ชื่อและคำอธิบาย 2 ภาษา ─── */}
      <section>
        <SectionHeading>{t("sectionTranslations")}</SectionHeading>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* ชื่อห้องพัก (ไทย) */}
          <div>
            <label htmlFor="nameTh" className="block text-sm font-medium text-gray-700 mb-1">
              {t("fields.nameTh")}
            </label>
            <input
              id="nameTh"
              name="nameTh"
              type="text"
              placeholder={t("fields.nameThPlaceholder")}
              className={inputClass(!!fieldErrors?.nameTh)}
            />
            <FieldError fieldErrors={fieldErrors} name="nameTh" />
          </div>

          {/* ชื่อห้องพัก (อังกฤษ) */}
          <div>
            <label htmlFor="nameEn" className="block text-sm font-medium text-gray-700 mb-1">
              {t("fields.nameEn")}
            </label>
            <input
              id="nameEn"
              name="nameEn"
              type="text"
              placeholder={t("fields.nameEnPlaceholder")}
              className={inputClass(!!fieldErrors?.nameEn)}
            />
            <FieldError fieldErrors={fieldErrors} name="nameEn" />
          </div>

          {/* คำอธิบาย (ไทย) */}
          <div>
            <label htmlFor="descriptionTh" className="block text-sm font-medium text-gray-700 mb-1">
              {t("fields.descriptionTh")}
            </label>
            <textarea
              id="descriptionTh"
              name="descriptionTh"
              rows={3}
              placeholder={t("fields.descriptionThPlaceholder")}
              className={inputClass(false)}
            />
          </div>

          {/* คำอธิบาย (อังกฤษ) */}
          <div>
            <label htmlFor="descriptionEn" className="block text-sm font-medium text-gray-700 mb-1">
              {t("fields.descriptionEn")}
            </label>
            <textarea
              id="descriptionEn"
              name="descriptionEn"
              rows={3}
              placeholder={t("fields.descriptionEnPlaceholder")}
              className={inputClass(false)}
            />
          </div>
        </div>
      </section>

      {/* ─── Section: ข้อมูลห้อง ─── */}
      <section>
        <SectionHeading>{t("sectionSpecs")}</SectionHeading>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div>
            <label htmlFor="maxGuests" className="block text-sm font-medium text-gray-700 mb-1">
              {t("fields.maxGuests")}
            </label>
            <input
              id="maxGuests"
              name="maxGuests"
              type="number"
              min={1}
              defaultValue={2}
              className={inputClass(!!fieldErrors?.maxGuests)}
            />
            <FieldError fieldErrors={fieldErrors} name="maxGuests" />
          </div>

          <div>
            <label htmlFor="bedrooms" className="block text-sm font-medium text-gray-700 mb-1">
              {t("fields.bedrooms")}
            </label>
            <input
              id="bedrooms"
              name="bedrooms"
              type="number"
              min={0}
              defaultValue={1}
              className={inputClass(!!fieldErrors?.bedrooms)}
            />
            <FieldError fieldErrors={fieldErrors} name="bedrooms" />
          </div>

          <div>
            <label htmlFor="bathrooms" className="block text-sm font-medium text-gray-700 mb-1">
              {t("fields.bathrooms")}
            </label>
            <input
              id="bathrooms"
              name="bathrooms"
              type="number"
              min={0}
              defaultValue={1}
              className={inputClass(!!fieldErrors?.bathrooms)}
            />
            <FieldError fieldErrors={fieldErrors} name="bathrooms" />
          </div>

          <div>
            <label htmlFor="totalUnits" className="block text-sm font-medium text-gray-700 mb-1">
              {t("fields.totalUnits")}
            </label>
            <input
              id="totalUnits"
              name="totalUnits"
              type="number"
              min={1}
              defaultValue={1}
              className={inputClass(!!fieldErrors?.totalUnits)}
            />
            <FieldError fieldErrors={fieldErrors} name="totalUnits" />
          </div>
        </div>
      </section>

      {/* ─── Section: จำนวนคืน ─── */}
      <section>
        <SectionHeading>{t("sectionStayLimits")}</SectionHeading>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="minStayNights" className="block text-sm font-medium text-gray-700 mb-1">
              {t("fields.minStayNights")}
            </label>
            <input
              id="minStayNights"
              name="minStayNights"
              type="number"
              min={1}
              defaultValue={1}
              className={inputClass(!!fieldErrors?.minStayNights)}
            />
            <FieldError fieldErrors={fieldErrors} name="minStayNights" />
          </div>

          <div>
            <label htmlFor="maxStayNights" className="block text-sm font-medium text-gray-700 mb-1">
              {t("fields.maxStayNights")}
            </label>
            <input
              id="maxStayNights"
              name="maxStayNights"
              type="number"
              min={1}
              placeholder={t("fields.maxStayNightsPlaceholder")}
              className={inputClass(!!fieldErrors?.maxStayNights)}
            />
            <FieldError fieldErrors={fieldErrors} name="maxStayNights" />
          </div>
        </div>
      </section>

      {/* ─── Section: การแสดงผล ─── */}
      <section>
        <SectionHeading>{t("sectionDisplay")}</SectionHeading>
        <div className="max-w-xs">
          <label htmlFor="sortOrder" className="block text-sm font-medium text-gray-700 mb-1">
            {t("fields.sortOrder")}
          </label>
          <input
            id="sortOrder"
            name="sortOrder"
            type="number"
            min={0}
            defaultValue={0}
            className={inputClass(!!fieldErrors?.sortOrder)}
          />
          <FieldError fieldErrors={fieldErrors} name="sortOrder" />
        </div>
      </section>

      {/* ─── Server error (non-field errors) ─── */}
      {state?.success === false && state.error !== "validationError" && (
        <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
          {t(`errors.${state.error}`)}
        </p>
      )}

      {/* ─── Success message ─── */}
      {state?.success === true && (
        <p className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-700" role="alert">
          {t("success")}
        </p>
      )}

      <SubmitButton />
    </form>
  );
}
