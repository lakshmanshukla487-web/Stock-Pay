from django.urls import path, re_path

from . import desk, views as v

urlpatterns = [
    path("shop/home", v.ShopHome.as_view()),
    path("shop/distributors", v.Distributors.as_view()),
    path("shop/quote", v.Quote.as_view()),
    path("shop/loans", v.ShopLoans.as_view()),
    path("loans/<int:pk>", v.LoanDetail.as_view()),
    path("loans/<int:pk>/photo", v.LoanPhoto.as_view()),
    path("loans/<int:pk>/cancel", v.LoanCancel.as_view()),
    path("loans/<int:pk>/repay", v.Repay.as_view()),
    path("distributor/home", v.DistributorHome.as_view()),
    re_path(r"^distributor/loans/(?P<pk>\d+)/(?P<action>accept|decline|received|not-received)$",
            v.DistributorAction.as_view()),
    path("desk/overview", desk.Overview.as_view()),
    path("desk/loans", desk.Loans.as_view()),
    path("desk/loans/<int:pk>", desk.LoanView.as_view()),
    re_path(r"^desk/loans/(?P<pk>\d+)/(?P<action>approve|decline|payout)$", desk.LoanAction.as_view()),
    path("desk/repayments", desk.Repayments.as_view()),
    re_path(r"^desk/repayments/(?P<pk>\d+)/(?P<action>confirm|reject)$", desk.RepaymentAction.as_view()),
    path("desk/shops", desk.Shops.as_view()),
    path("desk/shops/<int:pk>", desk.ShopView.as_view()),
    path("desk/distributors", desk.Distributors.as_view()),
    path("desk/distributors/<int:pk>", desk.DistributorView.as_view()),
    re_path(r"^desk/(?P<kind>shops|distributors)/(?P<pk>\d+)/check$", desk.Verify.as_view()),
    re_path(r"^desk/(?P<kind>shops|distributors)/(?P<pk>\d+)/password$", desk.TemporaryPassword.as_view()),
    path("desk/ledger", desk.Ledger.as_view()),
    path("desk/ledger.csv", desk.LedgerFile.as_view()),
    path("desk/audit", desk.Audit.as_view()),
]
