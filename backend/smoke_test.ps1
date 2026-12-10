$ErrorActionPreference = "Stop"
$Base = "http://127.0.0.1:8000/api"

# Edit these test credentials to match existing users in your DB (except the new visitor)
$AdminUser = "Jairus"; $AdminPass = "Obwina01."
$OfficerUser = "Joseph"; $OfficerPass = "Maina01."
$StudentUser = "Mungai"; $StudentPass = "Munch_30."

$Suffix = Get-Random -Minimum 1000 -Maximum 9999
$VisUser = "vis_$Suffix"; $VisPass = "TestPass123!"

function Login-Jwt($u, $p) {
  $tok = Invoke-RestMethod -Method Post -Uri "$Base/auth/token/" -ContentType "application/json" -Body (@{ username = $u; password = $p } | ConvertTo-Json)
  return @{ Authorization = "Bearer $($tok.access)" }
}

function Try-Call($label, $scriptBlock) {
  try {
    $out = & $scriptBlock
    Write-Host "[OK]   $label" -ForegroundColor Green
    return $out
  } catch {
    $status = $_.Exception.Response.StatusCode.value__
    $msg = $_.Exception.Message
    Write-Host "[FAIL] $label (HTTP $status): $msg" -ForegroundColor Red
    return $null
  }
}

Write-Host "`n--- 1. VISITOR SIGN-UP, LOGIN & VISIT SUBMISSION ---" -ForegroundColor Cyan
Try-Call "Register visitor ($VisUser)" {
  Invoke-RestMethod -Method Post -Uri "$Base/accounts/register-visitor/" -ContentType "application/json" -Body (@{
    username = $VisUser; email = "$VisUser@example.com"; password = $VisPass; first_name = "Test"; last_name = "Visitor"
  } | ConvertTo-Json) | Out-Null
}
$visHdr = Login-Jwt $VisUser $VisPass
Try-Call "Visitor /accounts/me/" { Invoke-RestMethod -Method Get -Uri "$Base/accounts/me/" -Headers $visHdr | Out-Null }

$arr = (Get-Date).AddHours(2).ToString("o")
$dep = (Get-Date).AddHours(5).ToString("o")
$indVisit = Try-Call "Submit individual visit" {
  Invoke-RestMethod -Method Post -Uri "$Base/visitors/individual-visits/submit/" -Headers $visHdr -ContentType "application/json" -Body (@{
    purpose = "Campus tour"; host_name = "Dr. Ochieng"; host_department = "Computer Science"; expected_arrival = $arr; expected_departure = $dep
  } | ConvertTo-Json)
}
$grpVisit = Try-Call "Submit group visit" {
  Invoke-RestMethod -Method Post -Uri "$Base/visitors/group-visits/submit/" -Headers $visHdr -ContentType "application/json" -Body (@{
    organization_name = "Njoro High"; group_type = "SECONDARY_SCHOOL"; expected_count = 12; purpose = "Academic visit"; expected_arrival = $arr; expected_departure = $dep
  } | ConvertTo-Json)
}

Write-Host "`n--- 2. ADMIN ANALYTICS & VISIT APPROVALS ---" -ForegroundColor Cyan
$admHdr = Try-Call "Admin JWT login" { Login-Jwt $AdminUser $AdminPass }
if ($admHdr) {
  Try-Call "Analytics dashboard-stats" { Invoke-RestMethod -Method Get -Uri "$Base/analytics/dashboard-stats/?period=today" -Headers $admHdr | Out-Null }
  if ($indVisit.visit_id) {
    Try-Call "Approve individual visit #$($indVisit.visit_id)" {
      Invoke-RestMethod -Method Post -Uri "$Base/visitors/individual-visits/$($indVisit.visit_id)/approve/" -Headers $admHdr -ContentType "application/json" -Body "{}" | Out-Null
    }
  }
  if ($grpVisit.visit_id) {
    Try-Call "Approve group visit #$($grpVisit.visit_id)" {
      Invoke-RestMethod -Method Post -Uri "$Base/visitors/group-visits/$($grpVisit.visit_id)/approve/" -Headers $admHdr -ContentType "application/json" -Body "{}" | Out-Null
    }
  }
}

$myVisits = Try-Call "Visitor /visitors/my-visits/" { Invoke-RestMethod -Method Get -Uri "$Base/visitors/my-visits/" -Headers $visHdr }
$passToken = $myVisits.individual_visits[0].pass_details.token

Write-Host "`n--- 3. SECURITY OFFICER PRESENCE, ALERTS & GATE PASSES ---" -ForegroundColor Cyan
$offHdr = Try-Call "Officer JWT login" { Login-Jwt $OfficerUser $OfficerPass }
if ($offHdr) {
  Try-Call "Presence active" { Invoke-RestMethod -Method Get -Uri "$Base/presence/active/" -Headers $offHdr | Out-Null }
  Try-Call "Presence overdue" { Invoke-RestMethod -Method Get -Uri "$Base/presence/overdue/" -Headers $offHdr | Out-Null }
  Try-Call "Emergency alerts list" { Invoke-RestMethod -Method Get -Uri "$Base/presence/emergency/alerts/" -Headers $offHdr | Out-Null }
  Try-Call "Pending visits list" { Invoke-RestMethod -Method Get -Uri "$Base/visitors/pending-visits/" -Headers $offHdr | Out-Null }
  Try-Call "No-show visits list" { Invoke-RestMethod -Method Get -Uri "$Base/visitors/no-show-visits/" -Headers $offHdr | Out-Null }
  Try-Call "Mark overdue visits" { Invoke-RestMethod -Method Post -Uri "$Base/visitors/mark-overdue/" -Headers $offHdr -ContentType "application/json" -Body "{}" | Out-Null }
  if ($passToken) {
    Try-Call "Verify visitor pass" {
      Invoke-RestMethod -Method Post -Uri "$Base/visitors/verify-pass/" -Headers $offHdr -ContentType "application/json" -Body (@{ token = $passToken } | ConvertTo-Json) | Out-Null
    }
    Try-Call "Check-in visitor pass" {
      Invoke-RestMethod -Method Post -Uri "$Base/visitors/check-in/" -Headers $offHdr -ContentType "application/json" -Body (@{ token = $passToken } | ConvertTo-Json) | Out-Null
    }
    Try-Call "Check-out individual visitor" {
      Invoke-RestMethod -Method Post -Uri "$Base/visitors/visitor-checkout/" -Headers $offHdr -ContentType "application/json" -Body (@{ token = $passToken } | ConvertTo-Json) | Out-Null
    }
  }
}

Write-Host "`n--- 4. STUDENT QR, SOS & HISTORY ---" -ForegroundColor Cyan
$stuHdr = Try-Call "Student JWT login" { Login-Jwt $StudentUser $StudentPass }
if ($stuHdr) {
  $qr = Try-Call "Student QR generate" { Invoke-RestMethod -Method Post -Uri "$Base/presence/student-qr/" -Headers $stuHdr -ContentType "application/json" -Body "{}" }
  Try-Call "Student movement history" { Invoke-RestMethod -Method Get -Uri "$Base/presence/my-history/" -Headers $stuHdr | Out-Null }
  Try-Call "Student visits history" { Invoke-RestMethod -Method Get -Uri "$Base/visitors/my-visits/" -Headers $stuHdr | Out-Null }
  Try-Call "Student SOS trigger" {
    Invoke-RestMethod -Method Post -Uri "$Base/presence/emergency/trigger/" -Headers $stuHdr -ContentType "application/json" -Body (@{ message = "Smoke test SOS"; location = "Main Gate" } | ConvertTo-Json) | Out-Null
  }
  $stuTok = $qr.token; if (-not $stuTok) { $stuTok = $qr.qr_token }; if (-not $stuTok) { $stuTok = $qr.code }
if ($offHdr -and $stuTok) {
    Try-Call "Officer QR movement scan" {
      Invoke-RestMethod -Method Post -Uri "$Base/presence/movement/" -Headers $offHdr -ContentType "application/json" -Body (@{
        token = $stuTok
        gate_id = 1
        movement_type = "ENTRY"
      } | ConvertTo-Json) | Out-Null
    }
  }
  }
