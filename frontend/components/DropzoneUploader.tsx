"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ClipboardPaste, FileUp, X } from "lucide-react";
import { ApiClientError, uploadFileWithProgress } from "@/lib/api-client";
import type { UploadedFileResponse } from "@/lib/api-types";
import { formatBytes } from "@/lib/format";

export interface DropzoneUploaderProps {
  accept: string;
  supportedFormatsLabel: string;
  maxFileBytes: number;
  maxFiles: number;
  multiple: boolean;
  kindHint: "image" | "pdf";
  supportsClipboardPaste: boolean;
  allowReorder?: boolean;
  uploadedFiles: UploadedFileResponse[];
  onFilesChange: (files: UploadedFileResponse[]) => void;
}

export function DropzoneUploader({
  accept,
  supportedFormatsLabel,
  maxFileBytes,
  maxFiles,
  multiple,
  kindHint,
  supportsClipboardPaste,
  allowReorder = false,
  uploadedFiles,
  onFilesChange,
}: DropzoneUploaderProps) {
  const inputId = useId();
  const hintId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [dragging, setDragging] = useState(false);
  const [uploadingName, setUploadingName] = useState<string | null>(null);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const handleSelectedFiles = useCallback(
    async (incoming: FileList | File[]) => {
      const list = Array.from(incoming);
      if (list.length === 0) return;

      setError(null);
      const current = multiple ? [...uploadedFiles] : [];
      const availableSlots = multiple ? Math.max(0, maxFiles - current.length) : 1;

      if (availableSlots === 0) {
        setError(`Maximum of ${maxFiles} file(s) already added. Remove one to add another.`);
        return;
      }

      const toUpload = list.slice(0, availableSlots);
      if (list.length > availableSlots) {
        setError(`Only the first ${availableSlots} file(s) were queued (limit: ${maxFiles}).`);
      }

      for (const file of toUpload) {
        if (file.size <= 0) {
          setError(`"${file.name}" is empty (0 bytes) and cannot be processed.`);
          continue;
        }
        if (file.size > maxFileBytes) {
          setError(
            `"${file.name}" (${formatBytes(file.size)}) exceeds the ${formatBytes(maxFileBytes)} limit.`,
          );
          continue;
        }

        const controller = new AbortController();
        abortRef.current = controller;
        setUploadingName(file.name);
        setUploadPercent(0);

        try {
          const uploaded = await uploadFileWithProgress(
            file,
            kindHint,
            setUploadPercent,
            controller.signal,
          );
          current.push(uploaded);
          onFilesChange([...current]);
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") {
            setError(`Upload cancelled for "${file.name}".`);
            break;
          }
          setError(
            err instanceof ApiClientError
              ? err.message
              : `Failed to upload "${file.name}". Please try again.`,
          );
        } finally {
          abortRef.current = null;
          setUploadingName(null);
          setUploadPercent(0);
        }
      }
    },
    [kindHint, maxFileBytes, maxFiles, multiple, onFilesChange, uploadedFiles],
  );

  useEffect(() => {
    if (!supportsClipboardPaste) return;

    const onWindowPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
      ) {
        const inputType = (target as HTMLInputElement).type;
        if (inputType !== "file") return;
      }
      const items = event.clipboardData?.files;
      if (!items || items.length === 0) return;
      const images = Array.from(items).filter((f) => f.type.startsWith("image/"));
      if (images.length > 0) {
        event.preventDefault();
        void handleSelectedFiles(images);
      }
    };

    window.addEventListener("paste", onWindowPaste);
    return () => window.removeEventListener("paste", onWindowPaste);
  }, [handleSelectedFiles, supportsClipboardPaste]);

  function cancelUpload() {
    abortRef.current?.abort();
  }

  function removeFile(id: string) {
    onFilesChange(uploadedFiles.filter((f) => f.id !== id));
  }

  function moveFile(index: number, delta: -1 | 1) {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= uploadedFiles.length) return;
    const copy = [...uploadedFiles];
    const [item] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, item);
    onFilesChange(copy);
  }

  return (
    <div className="space-y-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer.files?.length) {
            void handleSelectedFiles(e.dataTransfer.files);
          }
        }}
        className={`ff-card rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
          dragging
            ? "border-[var(--ff-accent)] bg-[var(--ff-surface-muted)]"
            : "border-[var(--ff-border)] bg-[var(--ff-surface)]"
        }`}
      >
        <FileUp className="mx-auto mb-3 h-8 w-8 text-[var(--ff-accent)]" aria-hidden="true" />
        <p className="text-base font-medium text-[var(--ff-text)]">
          Drag and drop {multiple ? "files" : "a file"} here
        </p>
        <p id={hintId} className="mt-1 text-sm text-[var(--ff-text-muted)]">
          Supported: {supportedFormatsLabel} · Max {formatBytes(maxFileBytes)} per file
          {multiple ? ` · Up to ${maxFiles} files` : ""}
        </p>

        {supportsClipboardPaste ? (
          <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-[var(--ff-text-muted)]">
            <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Tip: press Ctrl+V / Cmd+V anywhere on this tool to paste an image</span>
          </p>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          <input
            ref={inputRef}
            id={inputId}
            type="file"
            accept={accept}
            multiple={multiple}
            aria-describedby={hintId}
            className="visually-hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                void handleSelectedFiles(e.target.files);
                e.target.value = "";
              }
            }}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={uploadingName !== null}
            className="ff-control inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--ff-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--ff-accent-text)] hover:bg-[var(--ff-accent-hover)] disabled:opacity-60"
          >
            Choose {multiple ? "files" : "file"}
          </button>
        </div>
      </div>

      {uploadingName ? (
        <div
          aria-live="polite"
          className="ff-card flex flex-col gap-2 rounded-lg border border-[var(--ff-border)] bg-[var(--ff-surface)] p-4"
        >
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="truncate font-medium text-[var(--ff-text)]">
              Uploading {uploadingName} ({uploadPercent}%)
            </span>
            <button
              type="button"
              onClick={cancelUpload}
              className="ff-control inline-flex min-h-9 items-center rounded border border-[var(--ff-border)] px-2.5 text-xs font-medium text-[var(--ff-danger)] hover:bg-[var(--ff-surface-muted)]"
            >
              Cancel upload
            </button>
          </div>
          <progress
            value={uploadPercent}
            max={100}
            aria-label={`Upload progress for ${uploadingName}`}
            className="h-2 w-full overflow-hidden rounded-full accent-[var(--ff-accent)]"
          />
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="rounded-lg border border-[var(--ff-danger)] bg-[var(--ff-surface)] p-3 text-sm text-[var(--ff-danger)]"
        >
          {error}
        </div>
      ) : null}

      {uploadedFiles.length > 0 ? (
        <ul aria-label="Uploaded files ready for processing" className="space-y-2">
          {uploadedFiles.map((file, idx) => (
            <li
              key={file.id}
              className="ff-card flex items-center justify-between gap-3 rounded-lg border border-[var(--ff-border)] bg-[var(--ff-surface)] px-4 py-2.5 text-sm"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-[var(--ff-text)]">
                  {file.original_filename}
                </p>
                <p className="text-xs text-[var(--ff-text-muted)]">
                  Detected: {file.extension.toUpperCase()} · {formatBytes(file.size_bytes)}
                </p>
              </div>
              <div className="flex items-center gap-1">
                {allowReorder && uploadedFiles.length > 1 ? (
                  <>
                    <button
                      type="button"
                      onClick={() => moveFile(idx, -1)}
                      disabled={idx === 0}
                      aria-label={`Move ${file.original_filename} up`}
                      className="ff-control inline-flex min-h-9 min-w-9 items-center justify-center rounded border border-[var(--ff-border)] text-[var(--ff-text)] hover:bg-[var(--ff-surface-muted)] disabled:opacity-40"
                    >
                      <ArrowUp className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveFile(idx, 1)}
                      disabled={idx === uploadedFiles.length - 1}
                      aria-label={`Move ${file.original_filename} down`}
                      className="ff-control inline-flex min-h-9 min-w-9 items-center justify-center rounded border border-[var(--ff-border)] text-[var(--ff-text)] hover:bg-[var(--ff-surface-muted)] disabled:opacity-40"
                    >
                      <ArrowDown className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </>
                ) : null}
                <button
                  type="button"
                  onClick={() => removeFile(file.id)}
                  aria-label={`Remove ${file.original_filename}`}
                  className="ff-control inline-flex min-h-9 min-w-9 items-center justify-center rounded border border-[var(--ff-border)] text-[var(--ff-text-muted)] hover:bg-[var(--ff-surface-muted)] hover:text-[var(--ff-danger)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
