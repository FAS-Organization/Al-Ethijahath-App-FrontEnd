const STATUS = {
  sent: 'Awaiting approval',
  approved: 'Approved',
  rejected: 'Rejected',
  expired: 'Expired',
  superseded: 'Superseded',
  pending_approval: 'Awaiting approval',
}

export function serviceDocumentLabel(document) {
  const name = document.document_type === 'inspection'
    ? 'Inspection report'
    : document.document_type === 'completion'
      ? 'Completion card'
      : document.document_number || 'Document'
  // A previous backend may not have sent a version number. Never invent one.
  if (document.version == null) return name
  const status = STATUS[document.status]
  return [name, `v${document.version}`, status].filter(Boolean).join(' · ')
}
