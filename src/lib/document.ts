// CPF/CNPJ: máscara, validação de dígito verificador e tipo de documento.

export function onlyDigits(value: string): string {
  return (value || "").replace(/\D/g, "");
}

/** Aplica a máscara conforme o tamanho: 000.000.000-00 (CPF) ou 00.000.000/0000-00 (CNPJ). */
export function maskDocument(value: string): string {
  const d = onlyDigits(value).slice(0, 14);
  if (d.length <= 11) {
    return d
      .replace(/^(\d{3})(\d)/, "$1.$2")
      .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
      .replace(/\.(\d{3})(\d)/, ".$1-$2");
  }
  return d
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");
}

export function isValidCpf(value: string): boolean {
  const d = onlyDigits(value);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  for (let t = 9; t < 11; t++) {
    let sum = 0;
    for (let i = 0; i < t; i++) sum += Number(d[i]) * (t + 1 - i);
    const digit = ((sum * 10) % 11) % 10;
    if (Number(d[t]) !== digit) return false;
  }
  return true;
}

export function isValidCnpj(value: string): boolean {
  const d = onlyDigits(value);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const calc = (base: string) => {
    const weights = base.length === 12
      ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
      : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const sum = base.split("").reduce((acc, n, i) => acc + Number(n) * weights[i], 0);
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return Number(d[12]) === calc(d.slice(0, 12)) && Number(d[13]) === calc(d.slice(0, 13));
}

/** '' se vazio (opcional), 'cpf'/'cnpj' se válido, 'invalid' caso contrário. */
export function documentKind(value: string): "cpf" | "cnpj" | "invalid" | "" {
  const d = onlyDigits(value);
  if (!d) return "";
  if (isValidCpf(d)) return "cpf";
  if (isValidCnpj(d)) return "cnpj";
  return "invalid";
}
