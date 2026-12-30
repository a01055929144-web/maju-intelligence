"use client";

import { IconActionButton } from "@/components/ui/icon-action-button";
import { useState, type FormEvent } from "react";
import { Plus, Save } from "lucide-react";
import { formatBusinessNumber } from "@/domains/partner/directory";
import { formatPhoneNumber } from "@/lib/phone";

export type PartnerContactValue = { role: string; name: string; phone: string; email?: string; memo?: string; isPrimary: boolean };
export type PartnerProfileValue = {
  supplierAliases?: string;
  displayName: string;
  isActive?: boolean;
  businessNumber?: string;
  representativeName?: string;
  address?: string;
  addressDetail?: string;
  taxInvoiceEmail?: string;
  paymentTerms?: string;
  memo?: string;
  contacts?: readonly PartnerContactValue[];
};

type Props = {
  readonly value: PartnerProfileValue;
  /** CX-166 SQL 전: 매입처의 기존 단일 연락처/기본정보만 저장한다. */
  readonly legacySupplierSave?: boolean;
  /** CX-166 SQL 전: 매출처 원장의 기존 대표 연락처만 저장한다. */
  readonly legacyCustomerSave?: boolean;
  readonly schemaReady?: boolean;
  readonly onSave?: (value: PartnerProfileValue) => Promise<void> | void;
};

const blankContact = (): PartnerContactValue => ({ role: "담당자", name: "", phone: "", email: "", memo: "", isPrimary: false });

const phoneLabel = (role: string) => role === "매장" ? "매장 전화" : role === "대표" ? "대표 휴대전화" : role === "직원" ? "직원 휴대전화" : "전화";

export function PartnerProfileForm({ legacyCustomerSave = false, legacySupplierSave = false, onSave, schemaReady = false, value }: Props) {
  const [form, setForm] = useState(value);
  const [contacts, setContacts] = useState<PartnerContactValue[]>(value.contacts?.length ? [...value.contacts] : [blankContact()]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const editable = schemaReady && !!onSave;
  const existingEditable = (editable || legacySupplierSave || legacyCustomerSave) && !!onSave;

  const updateContact = (index: number, patch: Partial<PartnerContactValue>) => {
    setContacts((current) => current.map((contact, cursor) => cursor === index ? { ...contact, ...patch } : patch.isPrimary ? { ...contact, isPrimary: false } : contact));
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!existingEditable) return;
    setSaving(true);
    setMessage("");
    try {
      await onSave({ ...form, contacts });
      setMessage("저장했습니다.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "저장하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="space-y-4" onSubmit={submit}>
      {!schemaReady ? <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">{legacySupplierSave || legacyCustomerSave ? "기존 기본정보만 저장할 수 있습니다. 여러 연락처와 새 항목은 준비 뒤 열립니다." : "공통 기본정보 저장 준비 전입니다. 현재 등록된 정보만 표시합니다."}</p> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="상호"><input className="maju-input w-full" disabled={!(editable || legacySupplierSave)} onChange={(event) => setForm({ ...form, displayName: event.target.value })} value={form.displayName} /></Field>
        {legacySupplierSave && form.supplierAliases !== undefined && <Field label="매입 파일 별칭 (한 줄에 하나)">
          <textarea className="maju-input w-full" disabled={!existingEditable} onChange={event => setForm({ ...form, supplierAliases: event.target.value })} value={form.supplierAliases} />
        </Field>}
        <Field label="사업자등록번호"><input className="maju-input w-full" disabled={!(editable || legacySupplierSave)} inputMode="numeric" onChange={(event) => setForm({ ...form, businessNumber: event.target.value.replace(/\D/g, "").slice(0, 10) })} value={formatBusinessNumber(form.businessNumber)} /></Field>
        <Field label="대표자"><input className="maju-input w-full" disabled={!existingEditable} onChange={(event) => setForm({ ...form, representativeName: event.target.value })} value={form.representativeName ?? ""} /></Field>
        {schemaReady || legacySupplierSave || legacyCustomerSave || form.taxInvoiceEmail ? <Field label="계산서 받을 이메일"><input className="maju-input w-full" disabled={!(editable || legacySupplierSave || legacyCustomerSave)} onChange={(event) => setForm({ ...form, taxInvoiceEmail: event.target.value })} type="email" value={form.taxInvoiceEmail ?? ""} /></Field> : null}
        {schemaReady || legacySupplierSave || form.address ? <Field label="주소"><input className="maju-input w-full" disabled={!(editable || legacySupplierSave)} onChange={(event) => setForm({ ...form, address: event.target.value })} value={form.address ?? ""} /></Field> : null}
        {schemaReady || legacySupplierSave || form.addressDetail ? <Field label="상세주소"><input className="maju-input w-full" disabled={!(editable || legacySupplierSave)} onChange={(event) => setForm({ ...form, addressDetail: event.target.value })} value={form.addressDetail ?? ""} /></Field> : null}
        {schemaReady || legacySupplierSave || form.paymentTerms ? <Field label="결제조건"><input className="maju-input w-full" disabled={!existingEditable} onChange={(event) => setForm({ ...form, paymentTerms: event.target.value })} value={form.paymentTerms ?? ""} /></Field> : null}
        {legacySupplierSave || form.isActive !== undefined ? <Field label="거래 상태"><select className="maju-input w-full" disabled={!(editable || legacySupplierSave)} onChange={(event) => setForm({ ...form, isActive: event.target.value === "active" })} value={form.isActive === false ? "inactive" : "active"}><option value="active">거래 중</option><option value="inactive">중지</option></select></Field> : null}
      </div>
      <section className="space-y-2" aria-label="연락처">
        <div className="flex items-center justify-between gap-2"><h4 className="text-sm font-black">연락처</h4>{editable ? <button className="maju-button-secondary" onClick={() => setContacts((current) => [...current, blankContact()])} type="button"><Plus className="h-4 w-4" /> 행 추가</button> : null}</div>
        {contacts.map((contact, index) => (
          <div className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-2" key={index}>
            <Field label="구분"><input className="maju-input w-full" disabled={!editable} list="partner-contact-roles" onChange={(event) => updateContact(index, { role: event.target.value })} value={contact.role} /></Field>
            <Field label="이름"><input className="maju-input w-full" disabled={!existingEditable || legacyCustomerSave} onChange={(event) => updateContact(index, { name: event.target.value })} value={contact.name} /></Field>
            <Field label={phoneLabel(contact.role)}><input className="maju-input w-full" disabled={!existingEditable} inputMode="tel" onChange={(event) => updateContact(index, { phone: formatPhoneNumber(event.target.value) })} placeholder="010-0000-0000" value={formatPhoneNumber(contact.phone)} /></Field>
            <Field label="이메일"><input className="maju-input w-full" disabled={!existingEditable} onChange={(event) => updateContact(index, { email: event.target.value })} type="email" value={contact.email ?? ""} /></Field>
            {schemaReady ? <div className="sm:col-span-2"><Field label="연락처 메모"><input className="maju-input w-full" onChange={(event) => updateContact(index, { memo: event.target.value })} value={contact.memo ?? ""} /></Field></div> : null}
            {editable ? <div className="flex items-center justify-between gap-2 sm:col-span-2"><label className="flex items-center gap-2 text-sm font-bold"><input checked={contact.isPrimary} onChange={() => updateContact(index, { isPrimary: true })} type="radio" /> 대표 연락처</label>{contacts.length > 1 ? <IconActionButton action="delete" label="연락처 삭제" onClick={() => setContacts((current) => current.filter((_, cursor) => cursor !== index))} /> : null}</div> : contact.isPrimary ? <p className="text-xs font-bold text-teal-700 sm:col-span-2">대표 연락처</p> : null}
          </div>
        ))}
        <datalist id="partner-contact-roles"><option value="매장" /><option value="대표" /><option value="직원" /></datalist>
      </section>
      {schemaReady || legacySupplierSave || form.memo ? <Field label="메모"><textarea className="maju-input min-h-24 w-full resize-y py-3" disabled={!existingEditable} onChange={(event) => setForm({ ...form, memo: event.target.value })} value={form.memo ?? ""} /></Field> : null}
      {message ? <p className="text-sm font-bold" role="status">{message}</p> : null}
      {existingEditable ? <button className="maju-button-primary" disabled={saving} type="submit"><Save className="h-4 w-4" /> {saving ? "저장 중" : "저장"}</button> : null}
    </form>
  );
}

function Field({ children, label }: { children: React.ReactNode; label: string }) {
  return <label className="block space-y-1"><span className="text-xs font-bold text-slate-600">{label}</span>{children}</label>;
}
