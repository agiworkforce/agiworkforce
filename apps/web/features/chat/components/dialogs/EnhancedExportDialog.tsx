import React, { useState } from 'react';
import {
  Badge,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  Button,
  Input,
  Spinner,
} from '@agiworkforce/ui';
import { Label } from '@agiworkforce/ui';
import { Checkbox } from '@agiworkforce/ui';
import { cn } from '@shared/lib/utils';
import { toast } from 'sonner';
import { FileText, FileJson, FileCode, Download, Check } from 'lucide-react';
import type { ChatSession, ChatMessage } from '../../types';
import { ChatExportService } from '../../services/conversation-export';
import {
  downloadAsMarkdown,
  downloadAsPDF,
  downloadAsDOCX,
} from '../../services/document-export-service';
import { memoWhenClosed } from '@shared/lib/memo-when-closed';

interface EnhancedExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  session: ChatSession | null;
  messages: ChatMessage[];
}

type ExportFormat = 'markdown' | 'json' | 'html' | 'pdf' | 'docx';

const EXPORT_FORMATS: Array<{
  id: ExportFormat;
  name: string;
  description: string;
  icon: React.ReactNode;
  extension: string;
  color: string;
}> = [
  {
    id: 'markdown',
    name: 'Markdown',
    description: 'Plain text with formatting',
    icon: <FileText className="h-5 w-5" />,
    extension: '.md',
    color: 'text-blue-500',
  },
  {
    id: 'pdf',
    name: 'PDF',
    description: 'Portable document format',
    icon: <FileText className="h-5 w-5" />,
    extension: '.pdf',
    color: 'text-muted-foreground',
  },
  {
    id: 'docx',
    name: 'Word document',
    description: 'Microsoft Word format',
    icon: <FileText className="h-5 w-5" />,
    extension: '.docx',
    color: 'text-blue-600',
  },
  {
    id: 'html',
    name: 'HTML',
    description: 'Web page format',
    icon: <FileCode className="h-5 w-5" />,
    extension: '.html',
    color: 'text-muted-foreground',
  },
  {
    id: 'json',
    name: 'JSON',
    description: 'Machine-readable data',
    icon: <FileJson className="h-5 w-5" />,
    extension: '.json',
    color: 'text-muted-foreground',
  },
];

function EnhancedExportDialogImpl({
  open,
  onOpenChange,
  session,
  messages,
}: EnhancedExportDialogProps) {
  const [selectedFormat, setSelectedFormat] = useState<ExportFormat>('markdown');
  const [includeMetadata, setIncludeMetadata] = useState(true);
  const [includeTimestamps, setIncludeTimestamps] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [customFilename, setCustomFilename] = useState('');

  const exportService = new ChatExportService();

  const handleExport = async () => {
    if (!session) {
      toast.error('No session selected');
      return;
    }

    setIsExporting(true);
    try {
      const baseFilename =
        customFilename.trim() || session.title.replace(/[^a-z0-9]/gi, '-').toLowerCase();
      const selectedFormatData = EXPORT_FORMATS.find((f) => f.id === selectedFormat);
      const filename = `${baseFilename}${selectedFormatData?.extension || '.txt'}`;

      const contentOptions = { includeTimestamps };
      const options = {
        title: session.title,
        metadata: includeMetadata
          ? {
              Created: session.createdAt.toLocaleString(),
              Updated: session.updatedAt.toLocaleString(),
              Messages: messages.length.toString(),
            }
          : undefined,
      };

      switch (selectedFormat) {
        case 'markdown': {
          const content = exportService.exportAsMarkdown(session, messages, {
            ...contentOptions,
            includeMetadata,
          });
          await downloadAsMarkdown(content, filename, options);
          break;
        }

        case 'pdf': {
          const content = exportService.exportAsMarkdown(session, messages, contentOptions);
          await downloadAsPDF(content, filename, options);
          break;
        }

        case 'docx': {
          const content = exportService.exportAsMarkdown(session, messages, contentOptions);
          await downloadAsDOCX(content, filename, options);
          break;
        }

        case 'html': {
          const content = exportService.exportAsHTML(session, messages, contentOptions);
          exportService.downloadFile(content, filename, 'text/html');
          break;
        }

        case 'json': {
          const content = exportService.exportAsJSON(session, messages);
          exportService.downloadFile(content, filename, 'application/json');
          break;
        }
      }

      toast.success(`Exported as ${selectedFormatData?.name}`);
      onOpenChange(false);
    } catch (error) {
      console.error('[Export] Failed:', error);
      toast.error('Export failed. Please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  const selectedFormatData = EXPORT_FORMATS.find((f) => f.id === selectedFormat);
  const supportsMetadataOption = selectedFormat === 'markdown';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Export chat</DialogTitle>
          <DialogDescription>Choose a format for this chat.</DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-4">
          <div className="space-y-3">
            <Label className="text-sm font-semibold">Format</Label>
            <div className="grid grid-cols-2 gap-3">
              {EXPORT_FORMATS.map((format) => (
                <button
                  key={format.id}
                  onClick={() => setSelectedFormat(format.id)}
                  className={cn(
                    'group flex items-start gap-3 rounded-lg border-2 p-4 text-start transition-all hover:bg-accent',
                    selectedFormat === format.id
                      ? 'border-primary bg-primary/5'
                      : 'border-transparent',
                  )}
                >
                  <div className={cn('mt-0.5', format.color)}>{format.icon}</div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold">{format.name}</p>
                      {selectedFormat === format.id && <Check className="h-4 w-4 text-primary" />}
                    </div>
                    {/* Muted text on the hover background is 4.37:1, under AA's 4.5:1. */}
                    <p className="mt-1 text-xs text-muted-foreground group-hover:text-foreground">
                      {format.description}
                    </p>
                    <Badge variant="secondary" className="mt-2 text-xs">
                      {format.extension}
                    </Badge>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="filename" className="text-sm">
              File name (optional)
            </Label>
            <div className="flex items-center gap-2">
              <Input
                id="filename"
                placeholder={session?.title || 'chat-export'}
                value={customFilename}
                onChange={(e) => setCustomFilename(e.target.value)}
                className="flex-1"
              />
              <span className="shrink-0 text-sm text-muted-foreground">
                {selectedFormatData?.extension}
              </span>
            </div>
          </div>

          {selectedFormat !== 'json' && (
            <div className="space-y-3">
              <Label className="text-sm font-semibold">Options</Label>
              <div className="space-y-2">
                {supportsMetadataOption && (
                  <label className="flex cursor-pointer items-center gap-2">
                    <Checkbox
                      checked={includeMetadata}
                      onCheckedChange={(checked) => setIncludeMetadata(checked === true)}
                    />
                    <span className="text-sm">Include metadata (title, date, message count)</span>
                  </label>
                )}
                <label className="flex cursor-pointer items-center gap-2">
                  <Checkbox
                    checked={includeTimestamps}
                    onCheckedChange={(checked) => setIncludeTimestamps(checked === true)}
                  />
                  <span className="text-sm">Include message timestamps</span>
                </label>
              </div>
            </div>
          )}

          {session && (
            <div className="rounded-lg bg-muted p-4 text-sm">
              <p className="mb-2 font-semibold">Summary</p>
              <div className="space-y-1 text-muted-foreground">
                <p>
                  <span className="font-medium">Chat:</span> {session.title}
                </p>
                <p>
                  <span className="font-medium">Messages:</span> {messages.length}
                </p>
                <p>
                  <span className="font-medium">Format:</span> {selectedFormatData?.name}
                </p>
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleExport} disabled={isExporting || !session}>
            {isExporting ? (
              <>
                <Spinner size="sm" className="me-2" aria-hidden="true" />
                Exporting...
              </>
            ) : (
              <>
                <Download className="me-2 h-4 w-4" />
                Export {selectedFormatData?.name}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export const EnhancedExportDialog = memoWhenClosed(EnhancedExportDialogImpl);
