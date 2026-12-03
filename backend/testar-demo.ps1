param(
    [string]$BaseUrl = 'http://localhost:5000',
    [ValidateRange(2, 128)]
    [int]$RequisicoesConcorrentes = 32
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Net.Http
$base = $BaseUrl.TrimEnd('/')
$produtoId = 'prd_201'
$cliente = [System.Net.Http.HttpClient]::new()

try {
    $estoqueInicial = Invoke-RestMethod -Uri "$base/demo/estoque"
    if ($estoqueInicial.estoque -ne 1) {
        throw "Reinicie a API antes do teste. Estoque encontrado: $($estoqueInicial.estoque)."
    }

    $compras = [System.Collections.Generic.List[object]]::new()
    $tarefas = [System.Collections.Generic.List[object]]::new()
    for ($indice = 0; $indice -lt $RequisicoesConcorrentes; $indice++) {
        $compra = @{
            tentativaId = [guid]::NewGuid().ToString()
            usuario = "comprador-$indice"
            produtoId = $produtoId
            quantidade = 1
        }
        $compras.Add($compra)
        $conteudo = [System.Net.Http.StringContent]::new(
            ($compra | ConvertTo-Json -Compress),
            [System.Text.Encoding]::UTF8,
            'application/json'
        )
        $tarefas.Add($cliente.PostAsync("$base/demo/compras", $conteudo))
    }

    [System.Threading.Tasks.Task]::WaitAll([System.Threading.Tasks.Task[]]$tarefas.ToArray())
    $respostas = for ($indice = 0; $indice -lt $tarefas.Count; $indice++) {
        $resposta = $tarefas[$indice].GetAwaiter().GetResult()
        [pscustomobject]@{
            Tentativa = $compras[$indice].tentativaId
            Status = [int]$resposta.StatusCode
            Corpo = ($resposta.Content.ReadAsStringAsync().GetAwaiter().GetResult() | ConvertFrom-Json)
            Compra = $compras[$indice]
        }
    }

    $aprovadas = @($respostas | Where-Object Status -eq 200)
    $recusadas = @($respostas | Where-Object Status -eq 409)
    if ($aprovadas.Count -ne 1 -or $recusadas.Count -ne ($RequisicoesConcorrentes - 1)) {
        throw "Esperada uma aprovação e $($RequisicoesConcorrentes - 1) recusas. Recebido: $($respostas.Status -join ', ')."
    }

    $vencedora = $aprovadas[0]
    $pedidoId = $vencedora.Corpo.pedidoId
    if (-not $pedidoId) {
        throw 'A compra aprovada não retornou pedidoId.'
    }

    $repeticao = $cliente.PostAsync(
        "$base/demo/compras",
        [System.Net.Http.StringContent]::new(
            ($vencedora.Compra | ConvertTo-Json -Compress),
            [System.Text.Encoding]::UTF8,
            'application/json'
        )
    ).GetAwaiter().GetResult()
    $corpoRepeticao = $repeticao.Content.ReadAsStringAsync().GetAwaiter().GetResult() | ConvertFrom-Json
    if ([int]$repeticao.StatusCode -ne 200 -or $corpoRepeticao.pedidoId -ne $pedidoId) {
        throw 'Repetir a mesma tentativa deveria devolver o mesmo pedido.'
    }

    $compraAlterada = @{
        tentativaId = $vencedora.Tentativa
        usuario = 'outro-comprador'
        produtoId = $produtoId
        quantidade = 1
    }
    $conflito = $cliente.PostAsync(
        "$base/demo/compras",
        [System.Net.Http.StringContent]::new(
            ($compraAlterada | ConvertTo-Json -Compress),
            [System.Text.Encoding]::UTF8,
            'application/json'
        )
    ).GetAwaiter().GetResult()
    if ([int]$conflito.StatusCode -ne 409) {
        throw 'Reutilizar o identificador com outros dados deveria retornar HTTP 409.'
    }

    $estado = $null
    for ($indice = 0; $indice -lt 30; $indice++) {
        $estado = Invoke-RestMethod -Uri "$base/demo/mensagens/$pedidoId"
        if ($estado.estado -eq 'PROCESSADA') { break }
        Start-Sleep -Milliseconds 100
    }
    if ($estado.estado -ne 'PROCESSADA') {
        throw "Mensagem não processada. Estado atual: $($estado.estado)."
    }

    $estoqueFinal = Invoke-RestMethod -Uri "$base/demo/estoque"
    if ($estoqueFinal.estoque -ne 0) {
        throw "Estoque final esperado: 0. Recebido: $($estoqueFinal.estoque)."
    }

    Write-Output "PASSOU: $RequisicoesConcorrentes requisições simultâneas produziram uma compra aprovada (200) e $($RequisicoesConcorrentes - 1) recusas (409)."
    Write-Output "PASSOU: repetir $pedidoId devolveu o mesmo pedido sem novo desconto."
    Write-Output 'PASSOU: reutilizar o identificador com outros dados foi recusado (409).'
    Write-Output "PASSOU: mensagem $pedidoId processada; estoque final 0."
}
finally {
    $cliente.Dispose()
}
