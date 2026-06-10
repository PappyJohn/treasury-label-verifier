import { ChangeEvent, DragEvent, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileImage,
  Loader2,
  Monitor,
  Moon,
  Play,
  ShieldCheck,
  Sun,
  Upload,
  XCircle
} from "lucide-react";
import { createWorker } from "tesseract.js";
import {
  ApplicationRecord,
  ApplicationFields,
  BeverageType,
  CheckResult,
  CheckStatus,
  getTtbGuidance,
  GuidanceNote,
  sampleFields,
  standardGovernmentWarning,
  PublicColaReference,
  VerificationSummary,
  verifyLabel
} from "./verification";
import { matchRecordFromFile, sampleApplicationRecords } from "./applicationData";

type LabelInput = {
  id: string;
  name: string;
  source: "image" | "text";
  text: string;
  file?: File;
  previewUrl?: string;
  status: "ready" | "ocr" | "verified" | "error";
  applicationRecordId?: string;
  ocrMs?: number;
  error?: string;
  summary?: VerificationSummary;
};

type OcrResult = {
  text: string;
  ocrMs: number;
};

type ViewMode = "auto" | "light" | "dark";

const defaultApplicationRecordId = sampleApplicationRecords[0].id;

const emptyTextLabel = (applicationRecordId = defaultApplicationRecordId): LabelInput => ({
  id: crypto.randomUUID(),
  name: "Pasted label text",
  source: "text",
  text: "",
  applicationRecordId,
  status: "ready"
});

const queuePageSize = 50;
const viewModeStorageKey = "ttb-label-verifier-view-mode";

function storedViewMode(): ViewMode {
  try {
    const savedMode = localStorage.getItem(viewModeStorageKey);
    return savedMode === "light" || savedMode === "dark" ? savedMode : "auto";
  } catch {
    return "auto";
  }
}

export function App() {
  const [fields, setFields] = useState<ApplicationFields>(sampleFields);
  const [labels, setLabels] = useState<LabelInput[]>([emptyTextLabel()]);
  const [activeId, setActiveId] = useState<string>(labels[0].id);
  const [isDragging, setIsDragging] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [recordNotice, setRecordNotice] = useState("Loaded sample application record.");
  const [viewMode, setViewMode] = useState<ViewMode>(storedViewMode);

  const activeLabel = labels.find((label) => label.id === activeId) ?? labels[0];
  const activeRecordId = activeLabel?.applicationRecordId ?? "manual";
  const activeRecord = sampleApplicationRecords.find((record) => record.id === activeRecordId);
  const activeFields = activeRecord?.fields ?? fields;
  const aggregate = useMemo(() => aggregateResults(labels), [labels]);
  const ttbGuidance = useMemo(() => getTtbGuidance(activeFields), [activeFields]);
  const queuePageCount = Math.max(1, Math.ceil(labels.length / queuePageSize));
  const [queuePage, setQueuePage] = useState(0);
  const safeQueuePage = Math.min(queuePage, queuePageCount - 1);
  const queueStart = safeQueuePage * queuePageSize;
  const queueEnd = Math.min(labels.length, queueStart + queuePageSize);
  const visibleLabels = labels.slice(queueStart, queueEnd);

  useEffect(() => {
    const root = document.documentElement;

    if (viewMode === "auto") {
      root.removeAttribute("data-theme");
      try {
        localStorage.removeItem(viewModeStorageKey);
      } catch {
        // Browser storage can be unavailable in locked-down environments.
      }
    } else {
      root.dataset.theme = viewMode;
      try {
        localStorage.setItem(viewModeStorageKey, viewMode);
      } catch {
        // Theme still applies for the current session.
      }
    }
  }, [viewMode]);

  const updateField = <K extends keyof ApplicationFields>(key: K, value: ApplicationFields[K]) => {
    setFields({ ...activeFields, [key]: value });
    updateLabel(activeLabel.id, { applicationRecordId: undefined, summary: undefined, error: undefined, status: "ready" });
    setRecordNotice("Manual field edits are being used for this review.");
  };

  const updateActiveText = (value: string) => {
    updateLabel(activeLabel.id, { text: value, status: "ready", summary: undefined, error: undefined });
  };

  const updateLabel = (id: string, patch: Partial<LabelInput>) => {
    setLabels((current) => current.map((label) => (label.id === id ? { ...label, ...patch } : label)));
  };

  const addFiles = (files: FileList | File[]) => {
    const imageFiles = Array.from(files).filter((file) => file.type.startsWith("image/"));
    if (!imageFiles.length) return;

    const currentRecordId = activeRecord?.id ?? defaultApplicationRecordId;
    let matchedCount = 0;

    // In a production queue this assignment would come from secure submission
    // metadata. The prototype uses filename hints to show batch app matching.
    const nextLabels: LabelInput[] = imageFiles.map((file) => {
      const matchedRecord = matchRecordFromFile(file, sampleApplicationRecords);
      if (matchedRecord) matchedCount += 1;

      return {
        id: crypto.randomUUID(),
        name: file.name,
        source: "image",
        text: "",
        previewUrl: URL.createObjectURL(file),
        status: "ready",
        applicationRecordId: matchedRecord?.id ?? currentRecordId,
        file
      };
    });

    const filtered = labels.length === 1 && labels[0].source === "text" && !labels[0].text ? [] : labels;
    setLabels([...filtered, ...nextLabels]);
    setQueuePage(Math.floor(filtered.length / queuePageSize));
    setActiveId(nextLabels[0].id);

    const firstRecord = sampleApplicationRecords.find((record) => record.id === nextLabels[0].applicationRecordId);
    if (firstRecord) setFields(firstRecord.fields);

    setRecordNotice(
      matchedCount > 0
        ? `Matched ${matchedCount} of ${imageFiles.length} uploaded label filename(s) to application records.`
        : `Assigned uploaded labels to ${firstRecord?.id ?? "the current application record"}.`
    );
  };

  const loadApplicationRecord = (record: ApplicationRecord, notice = `Loaded ${record.id} from the prototype application lookup.`) => {
    setFields(record.fields);
    updateLabel(activeLabel.id, { applicationRecordId: record.id, summary: undefined, error: undefined, status: "ready" });
    setRecordNotice(notice);
  };

  const recognizeLabel = async (label: LabelInput): Promise<OcrResult> => {
    const file = label.file;
    if (!file) throw new Error("No image file is available for OCR.");

    const started = performance.now();
    const baseUrl = import.meta.env.BASE_URL.endsWith("/") ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`;
    const assetUrl = (path: string) => `${baseUrl}${path.replace(/^\//, "")}`;
    // OCR assets are bundled and loaded from this origin, avoiding blocked
    // external ML endpoints and keeping label images inside the browser.
    const worker = await createWorker("eng", 1, {
      workerPath: assetUrl("tesseract/worker.min.js"),
      corePath: assetUrl("tesseract/core"),
      langPath: assetUrl("tesseract/lang"),
      gzip: true,
      cacheMethod: "write",
      logger: () => undefined
    });

    try {
      const image = await resizeImage(file);
      const result = await worker.recognize(image);
      return {
        text: result.data.text,
        ocrMs: Math.round(performance.now() - started)
      };
    } finally {
      await worker.terminate();
    }
  };

  const runOcrForLabel = async (label: LabelInput) => {
    const file = label.file;
    if (!file) return;

    updateLabel(label.id, { status: "ocr", error: undefined });

    try {
      const result = await recognizeLabel(label);

      updateLabel(label.id, {
        text: result.text,
        ocrMs: result.ocrMs,
        status: "ready"
      });
    } catch (error) {
      updateLabel(label.id, {
        status: "error",
        error: error instanceof Error ? error.message : "OCR failed"
      });
    }
  };

  const runVerification = async () => {
    setIsVerifying(true);
    const updates = new Map<string, Partial<LabelInput>>();

    try {
      // Each queued label is checked against its own assigned application.
      // This keeps importer batches from accidentally sharing one field set.
      for (const label of labels) {
        let text = label.text;

        if (label.source === "image" && !text.trim()) {
          updateLabel(label.id, { status: "ocr", error: undefined, summary: undefined });
          try {
            const result = await recognizeLabel(label);
            text = result.text;
            updates.set(label.id, {
              text,
              ocrMs: result.ocrMs
            });
          } catch (error) {
            updates.set(label.id, {
              status: "error",
              error: error instanceof Error ? error.message : "OCR failed",
              summary: undefined
            });
            continue;
          }
        }

        if (!text.trim()) {
          updates.set(label.id, {
            ...(updates.get(label.id) ?? {}),
            status: "error",
            error: "No label text available for verification.",
            summary: undefined
          });
        } else {
          const recordForLabel = getRecordForLabel(label);
          const fieldsForLabel = recordForLabel?.fields ?? fields;
          updates.set(label.id, {
            ...(updates.get(label.id) ?? {}),
            status: "verified",
            summary: verifyLabel(text, fieldsForLabel),
            error: undefined
          });
        }
      }

      setLabels((current) =>
        current.map((label) => ({
          ...label,
          ...(updates.get(label.id) ?? {})
        }))
      );
    } finally {
      setIsVerifying(false);
    }
  };

  const loadSample = () => {
    const record = activeRecord ?? sampleApplicationRecords[0];
    const sample: LabelInput = {
      id: crypto.randomUUID(),
      name: `${record.id} sample label`,
      source: "text",
      text: record.sampleLabelText,
      applicationRecordId: record.id,
      status: "ready"
    };
    setFields(record.fields);
    setRecordNotice(`Loaded ${record.id} sample label from the prototype application lookup.`);
    setLabels([sample]);
    setActiveId(sample.id);
    setQueuePage(0);
  };

  const loadBatchSample = () => {
    const batchLabels: LabelInput[] = sampleApplicationRecords.map((record) => ({
      id: crypto.randomUUID(),
      name: `${record.id} sample label`,
      source: "text",
      text: record.sampleLabelText,
      applicationRecordId: record.id,
      status: "ready"
    }));

    setFields(sampleApplicationRecords[0].fields);
    setRecordNotice(`Loaded ${batchLabels.length} sample labels across ${sampleApplicationRecords.length} application records.`);
    setLabels(batchLabels);
    setActiveId(batchLabels[0].id);
    setQueuePage(0);
  };

  const reset = () => {
    const fresh = emptyTextLabel();
    setLabels([fresh]);
    setActiveId(fresh.id);
    setQueuePage(0);
    setFields(sampleApplicationRecords[0].fields);
    setRecordNotice("Ready with the first sample application record.");
  };

  return (
    <main className="app-shell">
      <section className="workspace">
        <header className="topbar">
          <div>
            <p className="eyebrow">TTB prototype</p>
            <h1>Alcohol Label Verification</h1>
          </div>
          <div className="topbar-actions">
            <ViewModeControl value={viewMode} onChange={setViewMode} />
            <button className="ghost-button" type="button" onClick={loadSample}>
              <ClipboardCheck size={18} />
              Load sample
            </button>
            <button className="ghost-button" type="button" onClick={loadBatchSample}>
              <ClipboardCheck size={18} />
              Load batch
            </button>
            <button className="ghost-button" type="button" onClick={reset}>
              Clear
            </button>
            <button className="primary-button" type="button" onClick={runVerification} disabled={isVerifying}>
              {isVerifying ? <Loader2 className="spin" size={18} /> : <Play size={18} />}
              {isVerifying ? "Verifying" : "Verify labels"}
            </button>
          </div>
        </header>

        <section className="summary-strip" aria-label="Verification summary">
          <SummaryTile label="Labels" value={labels.length.toString()} />
          <SummaryTile label="Checks passed" value={aggregate.pass.toString()} tone="pass" />
          <SummaryTile label="Needs review" value={aggregate.review.toString()} tone="review" />
          <SummaryTile label="Failed checks" value={aggregate.fail.toString()} tone="fail" />
        </section>

        <div className="work-grid">
          <section className="panel application-panel">
            <div className="panel-heading">
              <StepBadge value="Step 1" />
              <ShieldCheck size={18} />
              <h2>Application Fields</h2>
            </div>
            <p className="panel-note">Confirm the application for the selected label. Batch labels can use different applications.</p>
            <section className="lookup-box" aria-label="Application record source">
              <div>
                <span>Application for selected label</span>
                <strong>{activeRecord ? activeRecord.id : "Manual entry"}</strong>
              </div>
              <select
                value={activeRecordId}
                onChange={(event) => {
                  const record = sampleApplicationRecords.find((item) => item.id === event.target.value);
                  if (record) loadApplicationRecord(record);
                  else {
                    setFields(activeFields);
                    updateLabel(activeLabel.id, { applicationRecordId: undefined, summary: undefined, error: undefined, status: "ready" });
                    setRecordNotice("Manual field entry is being used for this review.");
                  }
                }}
              >
                <option value="manual">Manual entry</option>
                {sampleApplicationRecords.map((record) => (
                  <option key={record.id} value={record.id}>
                    {record.id} - {record.applicant}
                  </option>
                ))}
              </select>
              {activeRecord && (
                <p>
                  {activeRecord.applicant} - Received {activeRecord.receivedDate}
                </p>
              )}
              {activeRecord && <small>{activeRecord.sourceSystem} - {activeRecord.queueStatus}</small>}
              <small>{recordNotice}</small>
            </section>
            {activeRecord && <ApplicationMetadata record={activeRecord} />}
            <label className="field-block">
              <span>Beverage type</span>
              <select
                value={activeFields.beverageType}
                onChange={(event) => updateField("beverageType", event.target.value as BeverageType)}
              >
                <option value="distilledSpirits">Distilled spirits</option>
                <option value="wine">Wine</option>
                <option value="maltBeverage">Malt beverage</option>
              </select>
            </label>
            <label className="checkbox-row">
              <input
                checked={activeFields.imported}
                type="checkbox"
                onChange={(event) => updateField("imported", event.target.checked)}
              />
              Imported product
            </label>
            <FieldInput label="Brand name" value={activeFields.brandName} onChange={(value) => updateField("brandName", value)} />
            <FieldInput label="Fanciful name" value={activeFields.fancifulName ?? ""} onChange={(value) => updateField("fancifulName", value)} />
            <FieldInput label="Class/type" value={activeFields.classType} onChange={(value) => updateField("classType", value)} />
            {activeFields.beverageType === "wine" && (
              <>
                <FieldInput label="Grape varietal(s)" value={activeFields.grapeVarietals ?? ""} onChange={(value) => updateField("grapeVarietals", value)} />
                <FieldInput label="Wine appellation" value={activeFields.wineAppellation ?? ""} onChange={(value) => updateField("wineAppellation", value)} />
              </>
            )}
            <FieldInput label="Alcohol content" value={activeFields.alcoholContent} onChange={(value) => updateField("alcoholContent", value)} />
            <FieldInput label="Net contents" value={activeFields.netContents} onChange={(value) => updateField("netContents", value)} />
            <FieldInput label="Bottler/producer" value={activeFields.bottlerName} onChange={(value) => updateField("bottlerName", value)} />
            <FieldInput label="Country of origin" value={activeFields.countryOfOrigin} onChange={(value) => updateField("countryOfOrigin", value)} />
            <label className="field-block">
              <span>Government warning</span>
              <textarea
                value={activeFields.warningText}
                onChange={(event) => updateField("warningText", event.target.value)}
                rows={6}
              />
            </label>
            <button className="secondary-button" type="button" onClick={() => updateField("warningText", standardGovernmentWarning)}>
              Restore standard warning
            </button>
          </section>

          <section className="panel label-panel">
            <div className="panel-heading">
              <StepBadge value="Step 2" />
              <FileImage size={18} />
              <h2>Label Evidence</h2>
            </div>
            <p className="panel-note">Use either a label image or pasted label text. Both are not required.</p>
            <div
              className={`drop-zone ${isDragging ? "is-dragging" : ""}`}
              onDragOver={(event) => {
                event.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(event: DragEvent<HTMLDivElement>) => {
                event.preventDefault();
                setIsDragging(false);
                addFiles(event.dataTransfer.files);
              }}
            >
              <Upload size={22} />
              <span>Drop label image files</span>
              <label className="file-button">
                Choose image files
                <input multiple accept="image/*" type="file" onChange={(event: ChangeEvent<HTMLInputElement>) => event.target.files && addFiles(event.target.files)} />
              </label>
            </div>

            <div className="label-list">
              {visibleLabels.map((label) => (
                <button
                  key={label.id}
                  className={`label-row ${label.id === activeLabel.id ? "active" : ""}`}
                  type="button"
                  onClick={() => setActiveId(label.id)}
                >
                  <StatusIcon status={label.summary?.status ?? (label.status === "error" ? "fail" : "review")} working={label.status === "ocr"} />
                  <span className="label-copy">
                    <strong>{label.name}</strong>
                    <small>{labelApplicationName(label)}</small>
                  </span>
                  <small className={`status-pill ${label.summary?.status ?? label.status}`}>{labelStatus(label)}</small>
                </button>
              ))}
            </div>
            {labels.length > queuePageSize && (
              <div className="queue-pager" aria-label="Label queue pagination">
                <span>
                  Showing {queueStart + 1}-{queueEnd} of {labels.length}
                </span>
                <div>
                  <button
                    className="icon-button"
                    type="button"
                    aria-label="Previous labels"
                    disabled={safeQueuePage === 0}
                    onClick={() => setQueuePage((current) => Math.max(0, current - 1))}
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    className="icon-button"
                    type="button"
                    aria-label="Next labels"
                    disabled={safeQueuePage >= queuePageCount - 1}
                    onClick={() => setQueuePage((current) => Math.min(queuePageCount - 1, current + 1))}
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>
            )}

            {activeLabel && (
              <div className="label-detail">
                {activeLabel.previewUrl && <img className="label-preview" alt="" src={activeLabel.previewUrl} />}
                <div className="detail-toolbar">
                  <strong>{activeLabel.name}</strong>
                  {activeLabel.source === "image" && (
                    <button className="secondary-button compact" type="button" onClick={() => runOcrForLabel(activeLabel)}>
                      {activeLabel.status === "ocr" ? <Loader2 className="spin" size={16} /> : <FileImage size={16} />}
                      OCR
                    </button>
                  )}
                </div>
                {activeLabel.ocrMs && <p className="metric-line">OCR time: {(activeLabel.ocrMs / 1000).toFixed(1)}s</p>}
                {activeLabel.error && <p className="error-line">{activeLabel.error}</p>}
                <textarea
                  className="label-textarea"
                  value={activeLabel.text}
                  onChange={(event) => updateActiveText(event.target.value)}
                  rows={12}
                  placeholder="Paste label text here if no image is uploaded."
                />
              </div>
            )}
          </section>

          <section className="panel results-panel">
            <div className="panel-heading">
              <StepBadge value="Step 3" />
              <CheckCircle2 size={18} />
              <h2>Review Results</h2>
            </div>
            {activeLabel?.summary ? (
              <>
                <Results summary={activeLabel.summary} />
                <PublicRegistryReferences references={activeRecord?.publicRegistryReferences ?? []} />
                <Guidance notes={ttbGuidance} />
              </>
            ) : (
              <>
                <PublicRegistryReferences references={activeRecord?.publicRegistryReferences ?? []} />
                <Guidance notes={ttbGuidance} />
                <div className="empty-state">
                  <AlertTriangle size={22} />
                  <strong>Awaiting verification</strong>
                  <span>No results for the selected label.</span>
                </div>
              </>
            )}
          </section>
        </div>
      </section>
    </main>
  );
}

function SummaryTile({ label, value, tone }: { label: string; value: string; tone?: CheckStatus }) {
  return (
    <div className={`summary-tile ${tone ?? ""}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function ViewModeControl({ value, onChange }: { value: ViewMode; onChange: (value: ViewMode) => void }) {
  const options: Array<{ value: ViewMode; label: string; icon: typeof Monitor }> = [
    { value: "auto", label: "Auto", icon: Monitor },
    { value: "light", label: "Light", icon: Sun },
    { value: "dark", label: "Dark", icon: Moon }
  ];

  return (
    <div className="view-mode-control" role="group" aria-label="View mode">
      <span>View</span>
      {options.map((option) => {
        const Icon = option.icon;
        return (
          <button
            key={option.value}
            aria-pressed={value === option.value}
            className={value === option.value ? "active" : ""}
            type="button"
            onClick={() => onChange(option.value)}
          >
            <Icon size={16} />
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function StepBadge({ value }: { value: string }) {
  return <span className="step-badge">{value}</span>;
}

function FieldInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="field-block">
      <span>{label}</span>
      <input value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function ApplicationMetadata({ record }: { record: ApplicationRecord }) {
  return (
    <section className="metadata-box" aria-label="TTB form metadata">
      <strong>TTB F 5100.31 fields</strong>
      <dl>
        <dt>Serial</dt>
        <dd>{record.form.serialNumber}</dd>
        <dt>Source</dt>
        <dd>{record.form.sourceOfProduct}</dd>
        <dt>Product</dt>
        <dd>{record.form.productType}</dd>
        <dt>Permit</dt>
        <dd>{record.form.permitNumber}</dd>
        <dt>Formula</dt>
        <dd>{record.form.formulaId}</dd>
        <dt>Application</dt>
        <dd>{record.form.applicationType}</dd>
      </dl>
      {record.form.containerInformation && <p>{record.form.containerInformation}</p>}
    </section>
  );
}

function Guidance({ notes }: { notes: GuidanceNote[] }) {
  return (
    <section className="guidance-box" aria-label="TTB guidance notes">
      <strong>TTB context</strong>
      {notes.map((note) => (
        <div key={note.title}>
          <span>{note.title}</span>
          <p>{note.body}</p>
        </div>
      ))}
    </section>
  );
}

function PublicRegistryReferences({ references }: { references: PublicColaReference[] }) {
  return (
    <section className="registry-box" aria-label="Public COLA registry references">
      <strong>Prior public COLA references</strong>
      {references.length ? (
        references.map((reference) => (
          <article key={reference.ttbId}>
            <div>
              <span>{reference.ttbId}</span>
              <small>{Math.round(reference.confidence * 100)}% match</small>
            </div>
            <p>
              {reference.brandName} - {reference.holder} - {reference.status} {reference.approvedDate}
            </p>
            <p>{reference.note}</p>
          </article>
        ))
      ) : (
        <p>No prior public registry-style references linked to this application record.</p>
      )}
    </section>
  );
}

function Results({ summary }: { summary: VerificationSummary }) {
  return (
    <div className="results-stack">
      <div className={`overall-status ${summary.status}`}>
        <StatusIcon status={summary.status} />
        <span>{statusText(summary.status)}</span>
      </div>
      <div className="result-counts">
        <span>{summary.passCount} passed</span>
        <span>{summary.reviewCount} review</span>
        <span>{summary.failCount} failed</span>
      </div>
      {summary.results.map((result) => (
        <ResultRow key={result.key} result={result} />
      ))}
    </div>
  );
}

function ResultRow({ result }: { result: CheckResult }) {
  return (
    <article className={`result-row ${result.status}`}>
      <div className="result-title">
        <StatusIcon status={result.status} />
        <strong>{result.label}</strong>
        <span>{Math.round(result.confidence * 100)}%</span>
      </div>
      <dl>
        <dt>Expected</dt>
        <dd>{result.expected}</dd>
        <dt>Found</dt>
        <dd>{result.found}</dd>
      </dl>
      <p>{result.details}</p>
    </article>
  );
}

function StatusIcon({ status, working = false }: { status: CheckStatus; working?: boolean }) {
  if (working) return <Loader2 className="spin" size={18} />;
  if (status === "pass") return <CheckCircle2 size={18} />;
  if (status === "review") return <AlertTriangle size={18} />;
  return <XCircle size={18} />;
}

function statusText(status: CheckStatus) {
  if (status === "pass") return "Ready to approve";
  if (status === "review") return "Needs agent review";
  return "Issues found";
}

function getRecordForLabel(label: LabelInput) {
  return sampleApplicationRecords.find((record) => record.id === label.applicationRecordId);
}

function labelApplicationName(label: LabelInput) {
  const record = getRecordForLabel(label);
  return record ? `${record.id} - ${record.applicant}` : "Manual application fields";
}

function labelStatus(label: LabelInput) {
  if (label.status === "ocr") return "OCR";
  if (label.status === "error") return "Error";
  if (label.summary) return statusText(label.summary.status);
  return label.source === "image" ? "Queued" : "Ready";
}

function aggregateResults(labels: LabelInput[]) {
  return labels.reduce(
    (totals, label) => {
      if (!label.summary) return totals;
      totals.pass += label.summary.passCount;
      totals.review += label.summary.reviewCount;
      totals.fail += label.summary.failCount;
      return totals;
    },
    { pass: 0, review: 0, fail: 0 }
  );
}

async function resizeImage(file: File): Promise<Blob> {
  const imageUrl = URL.createObjectURL(file);
  const image = new Image();
  image.src = imageUrl;
  await image.decode();

  const maxSide = 1800;
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);

  const context = canvas.getContext("2d");
  if (!context) return file;

  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  URL.revokeObjectURL(imageUrl);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob ?? file), "image/jpeg", 0.92);
  });
}
