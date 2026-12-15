@extends('errors.layout')

@section('code', '419')
@section('title', 'Tu sesión expiró')
@section('message', 'Por seguridad, la página estuvo abierta mucho tiempo. Recárgala e inténtalo de nuevo.')
@section('primary')<a class="btn primary" href="javascript:location.reload()">Recargar</a>@endsection
