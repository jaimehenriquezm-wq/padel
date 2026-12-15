@extends('errors.layout')

@php
    // Mensajes propios (club suspendido, perfil sin acceso…); los genéricos del framework vienen en inglés y no se muestran.
    $detail = isset($exception) ? trim((string) $exception->getMessage()) : '';
    if (in_array($detail, ['This action is unauthorized.', 'Forbidden', 'Unauthorized.', 'Invalid signature.'], true)) {
        $detail = '';
    }
@endphp

@section('code', '403')
@section('title', 'No tienes acceso a esta página')
@section('message', $detail !== '' ? $detail : 'Tu cuenta no tiene permiso para ver esto. Si crees que deberías tenerlo, pídeselo a quien administra el club.')
