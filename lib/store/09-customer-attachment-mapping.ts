export function toCustomerAttachmentItem(row: {
  id: string;
  attachment_type: string;
  created_at: string;
  file_url: string | null;
  mime_type: string | null;
  storage_path?: string | null;
  title: string;
}) {
  return {
    id: row.id,
    attachmentType: row.attachment_type,
    createdAt: new Date(row.created_at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" }),
    fileUrl: row.file_url || (row.storage_path ? `/api/customer-attachments/file?path=${encodeURIComponent(row.storage_path)}` : ""),
    mimeType: row.mime_type || "",
    storagePath: row.storage_path || undefined,
    title: row.title
  };
}
