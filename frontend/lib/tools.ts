export interface V1ToolDefinition {
  slug: string;
  operationId: string;
  title: string;
  shortDescription: string;
  category: "image" | "pdf";
  kindHint: "image" | "pdf";
  accept: string;
  multiple: boolean;
  supportsClipboardPaste: boolean;
}

export const V1_TOOLS: readonly V1ToolDefinition[] = [
  {
    slug: "image-convert",
    operationId: "image.convert",
    title: "Image Converter & Optimizer",
    shortDescription:
      "Convert JPEG, PNG, and WebP with resize, quality control, transparency handling, and batch mode.",
    category: "image",
    kindHint: "image",
    accept: ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp",
    multiple: true,
    supportsClipboardPaste: true,
  },
  {
    slug: "image-target-size",
    operationId: "image.target_size",
    title: "Target-Size Image Compressor",
    shortDescription:
      "Aim for an exact KB ceiling (e.g. under 200 KB) with honest reporting if unreachable.",
    category: "image",
    kindHint: "image",
    accept: ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp",
    multiple: true,
    supportsClipboardPaste: true,
  },
  {
    slug: "image-presets",
    operationId: "image.preset",
    title: "Photo & Signature Presets",
    shortDescription:
      "Passport, application portrait, and signature presets with editable dimensions and target KB.",
    category: "image",
    kindHint: "image",
    accept: ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp",
    multiple: false,
    supportsClipboardPaste: true,
  },
  {
    slug: "pdf-merge",
    operationId: "pdf.merge",
    title: "Merge PDFs",
    shortDescription: "Combine multiple PDF documents in exact order into one validated PDF.",
    category: "pdf",
    kindHint: "pdf",
    accept: ".pdf,application/pdf",
    multiple: true,
    supportsClipboardPaste: false,
  },
  {
    slug: "pdf-split",
    operationId: "pdf.split",
    title: "Split / Extract PDF Pages",
    shortDescription: "Extract selected pages or ranges (e.g. 1-3,5) into a clean PDF document.",
    category: "pdf",
    kindHint: "pdf",
    accept: ".pdf,application/pdf",
    multiple: false,
    supportsClipboardPaste: false,
  },
  {
    slug: "images-to-pdf",
    operationId: "pdf.images_to_pdf",
    title: "Images to PDF",
    shortDescription: "Package one or more JPEG, PNG, or WebP images into a multi-page PDF.",
    category: "pdf",
    kindHint: "image",
    accept: ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp",
    multiple: true,
    supportsClipboardPaste: true,
  },
];

export function getToolBySlug(slug: string): V1ToolDefinition | undefined {
  return V1_TOOLS.find((tool) => tool.slug === slug);
}
