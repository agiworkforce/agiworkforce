import React from 'react';
import { type UseFormReturn } from 'react-hook-form';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Button,
  Input,
  Spinner,
} from '@agiworkforce/ui';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@agiworkforce/ui';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@shared/ui/Form';
import { interpolate } from '@agiworkforce/ui/translate';
import { AUTH_PASSWORD_MIN_LENGTH, AUTH_PASSWORD_RULE_COPY } from '@/features/auth/authContract';
import { ENGLISH_ONLY } from '@shared/lib/english-only';
import { Save, Key, Eye, EyeOff } from 'lucide-react';
import {
  SESSION_TIMEOUT_MINUTES,
  formatSessionTimeout,
} from '@agiworkforce/cloud-contracts/account-security';
import type {
  SecuritySettingsFormData,
  ChangePasswordFormData,
} from '@features/settings/schemas/settings-validation';
import { SettingName } from '@/features/settings/components/SettingName';

interface TwoFactorPanelProps {
  securityForm: UseFormReturn<SecuritySettingsFormData>;
  isSaving: boolean;
  isUpdateSettingsPending: boolean;
  onSaveSecurity: (data: SecuritySettingsFormData) => void;
  passwordPanel: React.ReactNode;
}

function timeoutOptions(current: number): number[] {
  const known: readonly number[] = SESSION_TIMEOUT_MINUTES;
  return known.includes(current) ? [...known] : [...known, current].sort((a, b) => a - b);
}

export const TwoFactorPanel: React.FC<TwoFactorPanelProps> = ({
  securityForm,
  isSaving,
  isUpdateSettingsPending,
  onSaveSecurity,
  passwordPanel,
}) => (
  <Card className="border-border bg-card">
    <CardHeader>
      <CardTitle className="text-h5 text-foreground">Security settings</CardTitle>
      <CardDescription>Manage your account security and authentication</CardDescription>
    </CardHeader>
    <CardContent className="space-y-6">
      <Form {...securityForm}>
        <form onSubmit={securityForm.handleSubmit(onSaveSecurity)} className="space-y-6">
          <FormField
            control={securityForm.control}
            name="session_timeout"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-foreground">
                  <SettingName id="inactivitySignOut" />
                </FormLabel>
                <Select
                  value={field.value.toString()}
                  onValueChange={(value) => field.onChange(parseInt(value))}
                >
                  <FormControl hasDescription>
                    <SelectTrigger className="border-border bg-background text-foreground">
                      <SelectValue />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent {...ENGLISH_ONLY} className="border-border bg-popover">
                    {timeoutOptions(field.value).map((minutes) => (
                      <SelectItem key={minutes} value={minutes.toString()}>
                        {formatSessionTimeout(minutes)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormDescription>
                  Signs you out of this browser after this long without use. Never keeps you signed
                  in until you sign out.
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <div className="flex justify-end">
            <Button type="submit" disabled={isSaving || !securityForm.formState.isDirty}>
              {isUpdateSettingsPending ? (
                <Spinner size="sm" aria-hidden="true" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              Save security settings
            </Button>
          </div>
        </form>
      </Form>

      {passwordPanel}
    </CardContent>
  </Card>
);

interface PasswordPanelProps {
  passwordForm: UseFormReturn<ChangePasswordFormData>;
  isChangePasswordPending: boolean;
  blocked: boolean;
  hasPassword: boolean;
  showNewPassword: boolean;
  showConfirmPassword: boolean;
  error: string | null;
  notice: string | null;
  onPasswordSubmit: React.FormEventHandler<HTMLFormElement>;
  onReset: () => void;
  onAcknowledge: () => void;
  onToggleShowNewPassword: () => void;
  onToggleShowConfirmPassword: () => void;
}

export function PasswordPanel({
  passwordForm,
  isChangePasswordPending,
  blocked,
  hasPassword,
  showNewPassword,
  showConfirmPassword,
  error,
  notice,
  onPasswordSubmit,
  onReset,
  onAcknowledge,
  onToggleShowNewPassword,
  onToggleShowConfirmPassword,
}: PasswordPanelProps) {
  const { isValid, isDirty } = passwordForm.formState;

  return (
    <div className="border-t border-border pt-6">
      <Form {...passwordForm}>
        <form onSubmit={onPasswordSubmit} className="space-y-4">
          <h4 className="font-medium text-foreground">
            {hasPassword ? 'Change password' : 'Set a password'}
          </h4>

          {hasPassword ? (
            <FormField
              control={passwordForm.control}
              name="currentPassword"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm text-muted-foreground">Current Password</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      disabled={isChangePasswordPending || blocked}
                      type="password"
                      autoComplete="current-password"
                      className="border-border bg-background text-foreground"
                      placeholder="Enter current password"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          ) : (
            <p className="text-xs text-muted-foreground">
              Your account signs in without a password. You confirm it is you before one is set.
            </p>
          )}

          <FormField
            control={passwordForm.control}
            name="newPassword"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-sm text-muted-foreground">New Password</FormLabel>
                <div className="relative">
                  <FormControl hasDescription>
                    <Input
                      {...field}
                      disabled={isChangePasswordPending || blocked}
                      type={showNewPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      className="border-border bg-background pe-10 text-foreground"
                      placeholder="Enter new password"
                    />
                  </FormControl>
                  <button
                    type="button"
                    disabled={isChangePasswordPending || blocked}
                    onClick={onToggleShowNewPassword}
                    aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                    aria-pressed={showNewPassword}
                    className="absolute end-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center text-muted-foreground hover:text-foreground pointer-coarse:end-0 pointer-coarse:h-11 pointer-coarse:w-11"
                  >
                    {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <FormDescription className="text-xs">
                  {interpolate(AUTH_PASSWORD_RULE_COPY.label, {
                    minimum: AUTH_PASSWORD_MIN_LENGTH,
                  })}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={passwordForm.control}
            name="confirmPassword"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-sm text-muted-foreground">Confirm Password</FormLabel>
                <div className="relative">
                  <FormControl>
                    <Input
                      {...field}
                      disabled={isChangePasswordPending || blocked}
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      className="border-border bg-background pe-10 text-foreground"
                      placeholder="Confirm new password"
                    />
                  </FormControl>
                  <button
                    type="button"
                    disabled={isChangePasswordPending || blocked}
                    onClick={onToggleShowConfirmPassword}
                    aria-label={
                      showConfirmPassword ? 'Hide confirmed password' : 'Show confirmed password'
                    }
                    aria-pressed={showConfirmPassword}
                    className="absolute end-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center text-muted-foreground hover:text-foreground pointer-coarse:end-0 pointer-coarse:h-11 pointer-coarse:w-11"
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
                <FormMessage />
              </FormItem>
            )}
          />

          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          {notice ? (
            <p role="status" className="text-sm text-muted-foreground">
              {notice}
            </p>
          ) : null}
          <Button
            type="submit"
            disabled={blocked || isChangePasswordPending || !isValid || !isDirty}
            variant="outline"
            className="w-full border-border"
          >
            {isChangePasswordPending ? (
              <Spinner size="sm" aria-hidden="true" />
            ) : (
              <Key className="h-4 w-4" />
            )}
            {hasPassword ? 'Change password' : 'Set password'}
          </Button>
          {blocked ? (
            <Button type="button" variant="outline" onClick={onAcknowledge}>
              I checked my sign-in and sessions
            </Button>
          ) : null}
          <Button type="button" variant="ghost" onClick={onReset}>
            {isChangePasswordPending ? 'Cancel waiting' : 'Clear password form'}
          </Button>
        </form>
      </Form>
    </div>
  );
}
