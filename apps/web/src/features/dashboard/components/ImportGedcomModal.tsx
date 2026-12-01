import React, { useRef, useState } from 'react';
import { FileText, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const MAX_GEDCOM_BYTES = 10 * 1024 * 1024;

export interface ImportGedcomModalProps {
  open: boolean;
  importing: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (payload: { name?: string; gedcomText: string }) => void;
}

function stripGedExtension(fileName: string): string {
  return fileName.replace(/\.ged(com)?$/i, '').trim();
}

export const ImportGedcomModal: React.FC<ImportGedcomModalProps> = ({
  open,
  importing,
  error,
  onClose,
  onSubmit,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [projectName, setProjectName] = useState('');
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [gedcomText, setGedcomText] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const handleFile = async (file: File | null | undefined) => {
    if (!file) return;
    setLocalError(null);

    if (file.size === 0) {
      setLocalError('所选文件内容为空');
      return;
    }
    if (file.size > MAX_GEDCOM_BYTES) {
      setLocalError('GEDCOM 文件不能超过 10MB');
      return;
    }

    try {
      const text = await file.text();
      if (!text.trim()) {
        setLocalError('所选文件内容为空');
        return;
      }
      setGedcomText(text);
      setSelectedFileName(file.name);
      if (!projectName.trim()) {
        setProjectName(stripGedExtension(file.name).slice(0, 120));
      }
    } catch {
      setLocalError('读取文件失败，请确认文件编码为 UTF-8');
    }
  };

  const handleFormSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!gedcomText.trim()) {
      setLocalError('请先选择一个 .ged 文件');
      return;
    }
    setLocalError(null);
    onSubmit({
      name: projectName.trim() || undefined,
      gedcomText,
    });
  };

  const displayError = localError || error;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !importing) {
          onClose();
        }
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>导入 GEDCOM 家族项目</DialogTitle>
          <DialogDescription>
            支持标准 GEDCOM 7.0（.ged）文件并兼容常见 5.5.1 格式，导入后将创建为新的家族项目。
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleFormSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="gedcom-file-input">选择 GEDCOM 文件</Label>
            <input
              ref={fileInputRef}
              id="gedcom-file-input"
              type="file"
              accept=".ged,.gedcom,text/plain"
              className="sr-only"
              disabled={importing}
              onChange={(e) => {
                void handleFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <div
              role="button"
              tabIndex={0}
              onClick={() => !importing && fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (!importing && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                if (!importing) setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                if (!importing) {
                  void handleFile(e.dataTransfer.files?.[0]);
                }
              }}
              className={`flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                dragging
                  ? 'border-primary bg-primary/5'
                  : 'border-border bg-[var(--surface-subtle)] hover:border-primary/50 hover:bg-[var(--surface-hover)]'
              }`}
            >
              {selectedFileName ? (
                <>
                  <FileText size={20} className="text-primary" />
                  <span className="text-[13px] font-medium text-foreground break-all">
                    {selectedFileName}
                  </span>
                  <span className="text-[12px] text-muted-foreground">
                    点击或拖拽新文件以替换
                  </span>
                </>
              ) : (
                <>
                  <Upload size={20} className="text-muted-foreground" />
                  <span className="text-[13px] font-medium text-foreground">
                    点击选择或拖拽 .ged 文件至此
                  </span>
                  <span className="text-[12px] text-muted-foreground">
                    UTF-8 编码，最大 10MB
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="gedcom-project-name">家族项目名称</Label>
            <Input
              id="gedcom-project-name"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              maxLength={120}
              disabled={importing}
              autoComplete="off"
            />
          </div>

          {displayError && (
            <div
              role="alert"
              className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-[13px] text-destructive"
            >
              {displayError}
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={importing}
              onClick={onClose}
            >
              取消
            </Button>
            <Button type="submit" disabled={importing || !gedcomText}>
              {importing ? '正在导入…' : '导入并创建'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
