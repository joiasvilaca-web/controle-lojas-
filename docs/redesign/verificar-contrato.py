#!/usr/bin/env python3
"""Verificação de CONTRATO do redesign (somente leitura).
Compara os arquivos de interface alterados na branch atual com a base (padrão: origin/main) e avisa se ALGUM id, atributo data-* ou classe
que existia na base SUMIU. O JavaScript do app depende deles; remover/renomear desliga botões sem dar erro.

Uso (na raiz do projeto):
    python3 -I docs/redesign/verificar-contrato.py            # base = origin/main
    python3 -I docs/redesign/verificar-contrato.py origin/teste
Saída: lista do que sumiu por arquivo; código de saída 1 se algo sumiu, 0 se está tudo preservado.
Observação: é varredura de TEXTO (inclui strings de template do JavaScript). Itens novos são permitidos; só a perda é problema.
"""
import re, subprocess, sys

BASE = sys.argv[1] if len(sys.argv) > 1 else 'origin/main'
EXT = ('.html', '.js', '.css')
IGNORAR = ('tests/', 'docs/', '.claude/', 'sql/')


def git(*a):
    return subprocess.check_output(['git', *a], text=True, encoding='utf-8', errors='replace')


def itens(txt, ext):
    ids = set(re.findall(r'\bid\s*=\s*["\']([A-Za-z0-9_\-:]+)["\']', txt)) if ext != '.css' else set()
    data = set(re.findall(r'\bdata-[a-z0-9\-]+', txt)) if ext != '.css' else set()
    cls = set()
    if ext != '.css':
        for m in re.findall(r'class\s*=\s*["\']([^"\']+)["\']', txt):
            cls |= {c for c in m.split() if re.fullmatch(r'[A-Za-z_][\w\-]*', c)}
        for m in re.findall(r"classList\.(?:add|remove|toggle|contains|replace)\(([^)]*)\)", txt):
            cls |= {c for s in re.findall(r"""['"]([^'"]+)['"]""", m) for c in s.split() if re.fullmatch(r'[A-Za-z_][\w\-]*', c)}
    return ids, data, cls


def main():
    mudados = [f for f in git('diff', '--name-only', BASE, '--').splitlines()
               if f.endswith(EXT) and not f.startswith(IGNORAR)]
    if not mudados:
        print('Nenhum arquivo de interface alterado em relação a', BASE)
        return 0
    perdas = 0
    for f in mudados:
        ext = '.' + f.rsplit('.', 1)[-1]
        try:
            antes = git('show', f'{BASE}:{f}')
        except subprocess.CalledProcessError:
            print(f'[novo] {f}')
            continue
        try:
            depois = open(f, encoding='utf-8', errors='replace').read()
        except FileNotFoundError:
            print(f'[REMOVIDO] {f}'); perdas += 1; continue
        a, d = itens(antes, ext), itens(depois, ext)
        nomes = ('id', 'data-*', 'classe')
        falt = [sorted(x - y) for x, y in zip(a, d)]
        if any(falt):
            perdas += 1
            print(f'[SUMIU] {f}')
            for n, l in zip(nomes, falt):
                if l: print(f'   {n}: {", ".join(l[:30])}' + (' …' if len(l) > 30 else ''))
        else:
            print(f'[ok] {f}')
    print('\nRESULTADO:', 'ALGO SUMIU — revisar antes de aplicar' if perdas else 'contrato preservado (nada sumiu)')
    return 1 if perdas else 0


if __name__ == '__main__':
    sys.exit(main())
