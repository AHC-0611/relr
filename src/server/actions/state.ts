export type FormState = {
  ok?: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
  message?: string;
  devLink?: string;
  devCode?: string;
  redirectTo?: string;
};
