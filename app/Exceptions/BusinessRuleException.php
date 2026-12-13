<?php

namespace App\Exceptions;

use RuntimeException;

/** Una regla del club impide la operación; el mensaje se muestra tal cual al usuario. */
class BusinessRuleException extends RuntimeException {}
