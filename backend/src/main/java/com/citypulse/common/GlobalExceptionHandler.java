package com.citypulse.common;

import jakarta.servlet.http.HttpServletRequest;
import java.time.Instant;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.validation.FieldError;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

@RestControllerAdvice
public class GlobalExceptionHandler {
  @ExceptionHandler(ApiException.class)
  ResponseEntity<ErrorResponse> handleApiException(ApiException exception, HttpServletRequest request) {
    return response(exception.getStatus(), exception.getMessage(), request);
  }

  @ExceptionHandler(MethodArgumentNotValidException.class)
  ResponseEntity<ErrorResponse> handleValidation(
      MethodArgumentNotValidException exception,
      HttpServletRequest request) {
    String message = exception.getBindingResult().getFieldErrors().stream()
        .findFirst()
        .map(this::formatFieldError)
        .orElse("Invalid request");
    return response(HttpStatus.BAD_REQUEST, message, request);
  }

  @ExceptionHandler(MethodArgumentTypeMismatchException.class)
  ResponseEntity<ErrorResponse> handleTypeMismatch(
      MethodArgumentTypeMismatchException exception,
      HttpServletRequest request) {
    String message = "Invalid value for parameter '" + exception.getName() + "'";
    return response(HttpStatus.BAD_REQUEST, message, request);
  }

  @ExceptionHandler(AccessDeniedException.class)
  ResponseEntity<ErrorResponse> handleAccessDenied(
      AccessDeniedException exception,
      HttpServletRequest request) {
    return response(HttpStatus.FORBIDDEN, "You do not have permission to access this resource", request);
  }

  @ExceptionHandler(DataIntegrityViolationException.class)
  ResponseEntity<ErrorResponse> handleDataIntegrity(
      DataIntegrityViolationException exception,
      HttpServletRequest request) {
    return response(HttpStatus.CONFLICT, "Request could not be completed due to conflicting data", request);
  }

  @ExceptionHandler(ResponseStatusException.class)
  ResponseEntity<ErrorResponse> handleResponseStatus(
      ResponseStatusException exception,
      HttpServletRequest request) {
    HttpStatusCode statusCode = exception.getStatusCode();
    String message = exception.getReason() == null ? "Request failed" : exception.getReason();
    return ResponseEntity.status(statusCode).body(error(statusCode.value(), statusCode.toString(), message, request.getRequestURI()));
  }

  @ExceptionHandler(MaxUploadSizeExceededException.class)
  ResponseEntity<ErrorResponse> handleMaxUploadSize(
      MaxUploadSizeExceededException exception,
      HttpServletRequest request) {
    return response(
        HttpStatus.PAYLOAD_TOO_LARGE,
        "Ảnh tải lên vượt quá giới hạn 16 MB. Vui lòng chọn ảnh nhỏ hơn.",
        request);
  }

  @ExceptionHandler(NoResourceFoundException.class)
  ResponseEntity<ErrorResponse> handleNoResourceFound(
      NoResourceFoundException exception,
      HttpServletRequest request) {
    return response(HttpStatus.NOT_FOUND, "Resource not found", request);
  }

  @ExceptionHandler(Exception.class)
  ResponseEntity<ErrorResponse> handleUnexpected(Exception exception, HttpServletRequest request) {
    return response(HttpStatus.INTERNAL_SERVER_ERROR, "An unexpected server error occurred", request);
  }

  String formatFieldError(FieldError error) {
    return error.getField() + " " + error.getDefaultMessage();
  }

  private ResponseEntity<ErrorResponse> response(HttpStatus status, String message, HttpServletRequest request) {
    return ResponseEntity.status(status).body(error(status.value(), status.getReasonPhrase(), message, request.getRequestURI()));
  }

  private ErrorResponse error(int status, String error, String message, String path) {
    return new ErrorResponse(Instant.now(), status, error, message, path);
  }
}
